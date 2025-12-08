// ─────────────────────────────────────────────
// File: src/server.js
// ─────────────────────────────────────────────

import express from 'express';
import cors from 'cors';
import { MongoClient, ObjectId } from 'mongodb';
import 'dotenv/config';

import { chatBasedProfileUpdate } from './src/flows/chatBasedProfileUpdate.js';
import { processDocument } from './src/flows/processDocument.js';
import { generateFakeProfile } from './src/flows/generateFakeProfile.js';
import { intelligentFill } from './src/flows/intelligentFill.js';

const app = express();
const port = process.env.PORT || 4000;

// Middleware
app.use(
  cors({
    origin: '*',
    methods: ['GET', 'POST', 'OPTIONS', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);
app.use(express.json({ limit: '50mb' }));

// MongoDB Setup
const MONGODB_URI = process.env.MONGODB_URI || 'your-mongodb-atlas-connection-string';
const DB_NAME = 'formAutofill';

let db;
let formMappingsCollection;
let userDocumentsCollection;
let userProfilesCollection;

async function connectToMongoDB() {
  try {
    const client = new MongoClient(MONGODB_URI);
    await client.connect();
    console.log('✅ Connected to MongoDB Atlas');

    db = client.db(DB_NAME);
    formMappingsCollection = db.collection('formMappings');
    userDocumentsCollection = db.collection('userDocuments');
    userProfilesCollection = db.collection('userProfiles');

    await formMappingsCollection.createIndex({ page_url: 1 }, { unique: true });
    await userDocumentsCollection.createIndex({ userId: 1, documentType: 1 });
    await userProfilesCollection.createIndex({ userId: 1 }, { unique: true });
  } catch (err) {
    console.error('❌ MongoDB connection error:', err.message);
    process.exit(1);
  }
}

await connectToMongoDB();

// Health endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    time: new Date().toISOString(),
    database: db ? 'connected' : 'disconnected',
  });
});

// ─────────────────────────────
// CHAT ENDPOINT (Genkit-based)
// ─────────────────────────────

app.post('/api/chat', async (req, res) => {
  try {
    const { message, chatHistory, userProfile, documents } = req.body;

    const result = await chatBasedProfileUpdate({
      message,
      userProfile: userProfile || {},
      chatHistory: chatHistory || [],
      documents: documents || [],
    });

    // Match the response shape expected by sidepanel.js
    res.json({
      aiResponse: result.aiResponse,
      updatedProfile: result.updatedProfile,
    });
  } catch (error) {
    console.error('Chat error:', error);
    res.status(500).json({ error: 'Chat processing failed' });
  }
});

// ─────────────────────────────────────
// DOCUMENT PROCESSING (Genkit Vision)
// ─────────────────────────────────────

app.post('/api/process-document', async (req, res) => {
  try {
    const { fileName, fileDataUri, userId } = req.body;

    if (!fileDataUri || !userId) {
      return res.status(400).json({ error: 'Missing fileDataUri or userId' });
    }

    // Run Genkit flow
    const docResult = await processDocument({ fileDataUri });

    // Check for duplicates by userId + documentType
    const existingDoc = await userDocumentsCollection.findOne({
      userId,
      documentType: docResult.documentType,
    });

    if (existingDoc) {
      return res.json({
        duplicate: true,
        documentType: docResult.documentType,
      });
    }

    const documentRecord = {
      userId,
      name: fileName,
      documentType: docResult.documentType,
      profileSection: docResult.profileSection,
      confidence: docResult.confidence,
      extractedData: docResult.extractedData,
      createdAt: new Date(),
      // fileDataUri,
    };

    await userDocumentsCollection.insertOne(documentRecord);
    await updateUserProfile(userId, docResult.extractedData, docResult.profileSection);

    res.json({
      duplicate: false,
      ...documentRecord,
    });
  } catch (error) {
    console.error('Document processing error:', error);
    res.status(500).json({ error: 'Document processing failed' });
  }
});

// // ────────────────────────────────────────────────
// // INTELLIGENT FORM FILL (fake → real merge)
// // ────────────────────────────────────────────────

// app.post('/api/intelligent-fill', async (req, res) => {
//   try {
//     const { page_url, page_title, fields, userProfile, userDocuments } = req.body;

//     if (!page_url || !fields) {
//       return res.status(400).json({ error: "Missing 'page_url' or 'fields'" });
//     }

//     // 1) Check cache for fake profile + base mapping
//     let cached = await formMappingsCollection.findOne({ page_url });
//     let fakeProfile;
//     let baseMapping;

//     if (cached) {
//       fakeProfile = cached.userProfile;
//       baseMapping = cached.mappedFields;
//       console.log('✅ Using cached mapping for', page_url);
//     } else {
//       console.log('⚙️ Generating fake profile for', page_url);
//       const generated = await generateFakeProfile(fields, page_url);
//       fakeProfile = generated.userProfile;
//       baseMapping = generated.mappedFields;

//       await formMappingsCollection.updateOne(
//         { page_url },
//         {
//           $set: {
//             page_url,
//             page_title: page_title || null,
//             userProfile: fakeProfile,
//             mappedFields: baseMapping,
//             createdAt: new Date(),
//             updatedAt: new Date(),
//           },
//         },
//         { upsert: true },
//       );
//     }

//     const hasUserData = userProfile && Object.keys(userProfile).length > 0;

//     if (!hasUserData) {
//       // No real user data → return fake mapping
//       return res.json({
//         mappedFields: baseMapping,
//         usedRealData: false,
//       });
//     }

//     // 2) Use Genkit flow to merge real user data into mapping
//     const intelligentResult = await intelligentFill({
//       fields,
//       fakeProfile,
//       baseMapping,
//       realUserProfile: userProfile,
//       userDocuments: userDocuments || [],
//     });

//     res.json({
//       mappedFields: intelligentResult.mappedFields,
//       usedRealData: true,
//     });
//   } catch (error) {
//     console.error('Intelligent fill error:', error);
//     res.status(500).json({ error: 'Intelligent filling failed' });
//   }
// });


app.post('/api/intelligent-fill', async (req, res) => {
  try {
    const { page_url, page_title, fields, userDocuments } = req.body;

    if (!page_url || !fields) {
      return res.status(400).json({ error: "Missing 'page_url' or 'fields'" });
    }

    console.log("\n\n===================== 🧠 INTELLIGENT-FILL REQUEST =====================");
    console.log("Page URL:", page_url);
    console.log("Fields Count:", fields.length);
    console.log("Real Docs Present:", userDocuments?.length || 0);
    // console.log("Real Profile Present:", Object.keys(userProfile || {}).length);
    console.log("Real Profile Present: 0 (profile disabled)");


    // 1) CHECK CACHE
    let cached = await formMappingsCollection.findOne({ page_url });

    // -------------------------
    // CASE 1: CACHE EXISTS
    // -------------------------
    if (cached) {
      console.log("📦 CACHE HIT → Fake profile & mapping already stored in DB");

      // Log fake profile sample
      console.log("📌 Fake Profile (first 6 keys):");
      Object.entries(cached.userProfile)
        .slice(0, 6)
        .forEach(([k, v]) => console.log(`   ${k}: ${v}`));

      // Log mapped fields sample
      console.log("\n📌 Fake Mapped Fields (first 5 rows):");
      cached.mappedFields.slice(0, 5).forEach((f, i) => {
        console.log(`   ${i + 1}. ${f.label} → ${f.suggested_value}`);
      });
    }

    // -------------------------
    // CASE 2: NO CACHE → GENERATE
    // -------------------------
    let fakeProfile, baseMapping;

    if (!cached) {
      console.log("❌ No cached mapping found → GENERATING NEW FAKE PROFILE");

      const generated = await generateFakeProfile(fields, page_url);
      fakeProfile = generated.userProfile;
      baseMapping = generated.mappedFields;

      console.log("✨ New Fake Profile Generated");
      Object.entries(fakeProfile).slice(0, 6).forEach(([k, v]) => {
        console.log(`   ${k}: ${v}`);
      });

      console.log("\n✨ New Fake Mapping (first 5):");
      baseMapping.slice(0, 5).forEach((f, i) => {
        console.log(`   ${i + 1}. ${f.label} → ${f.suggested_value}`);
      });

      await formMappingsCollection.updateOne(
        { page_url },
        {
          $set: {
            page_url,
            page_title: page_title || null,
            userProfile: fakeProfile,
            mappedFields: baseMapping,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        },
        { upsert: true },
      );

      console.log("💾 Saved NEW fake profile + mapping to DB");

    } else {
      fakeProfile = cached.userProfile;
      baseMapping = cached.mappedFields;
    }

    // -------------------------
    // NO REAL USER DATA → RETURN BASE FAKE MAP
    // -------------------------
    const hasRealData =
      (userDocuments && userDocuments.length > 0) ||
      (userProfile && Object.keys(userProfile).length > 0);

    if (!hasRealData) {
      console.log("\n⚠️ No real profile/documents found → USING FAKE MAPPING ONLY\n");
      return res.json({
        mappedFields: baseMapping,
        usedRealData: false,
      });
    }

    // -------------------------
    // MERGE REAL DATA (Genkit)
    // -------------------------
    console.log("\n🧾 Real User Document Insights:");
    userDocuments.forEach((doc, i) => {
      console.log(`   Doc ${i + 1}: ${doc.documentType}`);
      Object.entries(doc.extractedData)
        .slice(0, 5)
        .forEach(([k, v]) => console.log(`      ${k}: ${v}`));
    });

    console.log("\n🔀 Running Genkit intelligent-fill…");

    const intelligentResult = await intelligentFill({
      fields,
      fakeProfile,
      baseMapping,
      //realUserProfile: userProfile,
      userDocuments: userDocuments || [],
    });

    console.log("🟢 Merge Completed. Sample Output:");
    intelligentResult.mappedFields.slice(0, 50).forEach((f, i) => {
      console.log(`   ${i + 1}. ${f.label} → ${f.suggested_value}`);
    });

    res.json({
      mappedFields: intelligentResult.mappedFields,
      usedRealData: true,
    });

  } catch (error) {
    console.error("❌ Intelligent fill error:", error);
    res.status(500).json({ error: "Intelligent filling failed" });
  }
});

// ─────────────────────────────
// ORIGINAL AUTO-MAP (FAKE ONLY)
// ─────────────────────────────
// new with debug logs
app.post('/api/auto-map', async (req, res) => {
  try {
    const { page_url, fields } = req.body;

    if (!page_url || !fields) {
      return res.status(400).json({ error: "Missing 'page_url' or 'fields'" });
    }

    console.log("\n\n===================== 📦 AUTO-MAP REQUEST =====================");
    console.log("Page URL:", page_url);
    console.log("Fields Count:", fields.length);

    const cachedMapping = await formMappingsCollection.findOne({ page_url });

    if (cachedMapping) {
      console.log("📦 CACHE HIT → Returning existing fake mapping");

      console.log("\n📌 Fake Profile (first 6 keys):");
      Object.entries(cachedMapping.userProfile || {})
        .slice(0, 6)
        .forEach(([k, v]) => console.log(`   ${k}: ${v}`));

      console.log("\n📌 Fake Mapped Fields (first 5 rows):");
      cachedMapping.mappedFields.slice(0, 5).forEach((f, i) => {
        console.log(`   ${i + 1}. ${f.label} → ${f.suggested_value}`);
      });

      return res.json({
        userProfile: cachedMapping.userProfile,
        mappedFields: cachedMapping.mappedFields,
        cached: true,
      });
    }

    // No cache → generate new fake mapping
    console.log("❌ No cache found → generating new fake profile + mapping");

    const generated = await generateFakeProfile(fields, page_url);

    const mappingDocument = {
      page_url,
      userProfile: generated.userProfile,
      mappedFields: generated.mappedFields,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    console.log("\n✨ New Fake Profile (first 6 keys):");
    Object.entries(generated.userProfile)
      .slice(0, 6)
      .forEach(([k, v]) => console.log(`   ${k}: ${v}`));

    console.log("\n✨ New Fake Mapping (first 5 rows):");
    generated.mappedFields.slice(0, 5).forEach((f, i) => {
      console.log(`   ${i + 1}. ${f.label} → ${f.suggested_value}`);
    });

    await formMappingsCollection.updateOne(
      { page_url },
      { $set: mappingDocument },
      { upsert: true }
    );

    return res.json({
      userProfile: generated.userProfile,
      mappedFields: generated.mappedFields,
      cached: false,
    });

  } catch (err) {
    console.error("❌ Error in auto-map:", err.message);
    return res.status(500).json({ error: `Server error: ${err.message}` });
  }
});


// old without debug logs *******************
// app.post('/api/auto-map', async (req, res) => {
//   try {
//     const { page_url, fields } = req.body;

//     if (!page_url || !fields) {
//       return res.status(400).json({ error: "Missing 'page_url' or 'fields'" });
//     }

//     const cachedMapping = await formMappingsCollection.findOne({ page_url });

//     if (cachedMapping) {
//       console.log('✅ Cached mapping found for:', page_url);
//       return res.json({
//         userProfile: cachedMapping.userProfile,
//         mappedFields: cachedMapping.mappedFields,
//         cached: true,
//       });
//     }

//     console.log('⚙️ Generating new mapping for:', page_url);
//     const generated = await generateFakeProfile(fields, page_url);

//     const mappingDocument = {
//       page_url,
//       userProfile: generated.userProfile,
//       mappedFields: generated.mappedFields,
//       createdAt: new Date(),
//       updatedAt: new Date(),
//     };

//     await formMappingsCollection.updateOne(
//       { page_url },
//       { $set: mappingDocument },
//       { upsert: true },
//     );

//     console.log('✅ Mapping saved to MongoDB for:', page_url);

//     return res.json({
//       userProfile: generated.userProfile,
//       mappedFields: generated.mappedFields,
//       cached: false,
//     });
//   } catch (err) {
//     console.error('❌ Error in auto-map:', err.message);
//     return res.status(500).json({ error: `Server error: ${err.message}` });
//   }
// });

// ─────────────────────────────
// USER DOCUMENTS ENDPOINTS
// ─────────────────────────────

app.get('/api/user/:userId/documents', async (req, res) => {
  try {
    const { userId } = req.params;
    const documents = await userDocumentsCollection.find({ userId }).toArray();
    res.json(documents);
  } catch (error) {
    console.error('Error fetching documents:', error);
    res.status(500).json({ error: 'Failed to fetch documents' });
  }
});

app.delete('/api/user/:userId/document/:documentId', async (req, res) => {
  try {
    const { userId, documentId } = req.params;
    await userDocumentsCollection.deleteOne({ userId, _id: new ObjectId(documentId) });
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting document:', error);
    res.status(500).json({ error: 'Failed to delete document' });
  }
});

// ─────────────────────────────
// USER PROFILE HELPER
// ─────────────────────────────

async function updateUserProfile(userId, extractedData, profileSection) {
  const update = {};
  update[`profile.${profileSection}`] = extractedData;

  await userProfilesCollection.updateOne(
    { userId },
    {
      $set: update,
      $currentDate: { lastUpdated: true },
    },
    { upsert: true },
  );
}

// ─────────────────────────────
// START SERVER
// ─────────────────────────────

app.listen(port, () => {
  console.log(`🚀 Genkit FormFlow server running on http://localhost:${port}`);
  console.log('📝 Available endpoints:');
  console.log('   GET  /health');
  console.log('   POST /api/chat');
  console.log('   POST /api/process-document');
  console.log('   POST /api/intelligent-fill');
  console.log('   POST /api/auto-map');
  console.log('   GET  /api/user/:userId/documents');
  console.log('   DELETE /api/user/:userId/document/:documentId');
});









// ********************************  first one *****************************8


// import express from 'express';
// import { GoogleGenerativeAI } from '@google/generative-ai';
// import cors from 'cors';
// import { MongoClient } from 'mongodb';
// import multer from 'multer';
// import 'dotenv/config';

// const app = express();
// const port = 4000;

// // Middleware
// app.use(cors({ origin: "*", methods: ["GET", "POST", "OPTIONS"], allowedHeaders: ["Content-Type", "Authorization"] }));
// app.use(express.json({ limit: '50mb' })); // Increase limit for base64 files

// // Initialize Gemini AI
// const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
// const model = genAI.getGenerativeModel({ model: "gemini-pro-vision" });
// const chatModel = genAI.getGenerativeModel({ model: "gemini-pro" });

// // MongoDB Configuration
// const MONGODB_URI = process.env.MONGODB_URI || 'your-mongodb-atlas-connection-string';
// const DB_NAME = 'formAutofill';

// let db;
// let formMappingsCollection;
// let userDocumentsCollection;
// let userProfilesCollection;

// // Connect to MongoDB
// async function connectToMongoDB() {
//   try {
//     const client = new MongoClient(MONGODB_URI);
//     await client.connect();
//     console.log('✅ Connected to MongoDB Atlas');
    
//     db = client.db(DB_NAME);
//     formMappingsCollection = db.collection('formMappings');
//     userDocumentsCollection = db.collection('userDocuments');
//     userProfilesCollection = db.collection('userProfiles');
    
//     // Create indexes
//     await formMappingsCollection.createIndex({ page_url: 1 }, { unique: true });
//     await userDocumentsCollection.createIndex({ userId: 1, documentType: 1 });
//     await userProfilesCollection.createIndex({ userId: 1 }, { unique: true });
    
//   } catch (error) {
//     console.error('❌ MongoDB connection error:', error.message);
//     process.exit(1);
//   }
// }

// // Initialize MongoDB connection
// await connectToMongoDB();

// // Health endpoint
// app.get('/health', (req, res) => {
//   res.json({ 
//     status: 'ok', 
//     uptime: process.uptime(), 
//     time: new Date().toISOString(),
//     database: db ? 'connected' : 'disconnected'
//   });
// });

// // ============ CHAT ENDPOINT ============
// app.post('/api/chat', async (req, res) => {
//   try {
//     const { message, chatHistory, userProfile, documents } = req.body;
    
//     // Build conversation context
//     const context = {
//       userProfile: userProfile || {},
//       documents: documents || [],
//       chatHistory: chatHistory || []
//     };
    
//     const prompt = `
// You are FormFlow AI, a friendly and intelligent assistant helping users manage their documents and auto-fill forms.

// Current User Profile:
// ${JSON.stringify(context.userProfile, null, 2)}

// User's Uploaded Documents:
// ${JSON.stringify(context.documents.map(d => ({
//   type: d.documentType,
//   name: d.name,
//   extractedData: d.extractedData
// })), null, 2)}

// Conversation History:
// ${context.chatHistory.map(msg => `${msg.role}: ${msg.content}`).join('\n')}

// User: ${message}

// Instructions:
// 1. If the user is greeting or making casual conversation, respond naturally and friendly.
// 2. If the user asks about their documents or profile, provide helpful information based on the data above.
// 3. If the user mentions updating their profile (like "I moved to Mumbai" or "My new phone is 9876543210"), extract and return the updated fields.
// 4. Be concise and helpful.

// Response format:
// {
//   "aiResponse": "Your natural language response here",
//   "updatedProfile": { 
//     // Only include if user wants to update profile
//     "identity": { "field": "value" }
//   }
// }
// `;

//     const result = await chatModel.generateContent(prompt);
//     const response = result.response.text();
    
//     // Parse AI response
//     let parsedResponse;
//     try {
//       // Try to extract JSON from response
//       const jsonMatch = response.match(/\{[\s\S]*\}/);
//       if (jsonMatch) {
//         parsedResponse = JSON.parse(jsonMatch[0]);
//       } else {
//         parsedResponse = { aiResponse: response };
//       }
//     } catch (e) {
//       parsedResponse = { aiResponse: response };
//     }
    
//     res.json(parsedResponse);
    
//   } catch (error) {
//     console.error('Chat error:', error);
//     res.status(500).json({ error: 'Chat processing failed' });
//   }
// });

// // ============ DOCUMENT PROCESSING ENDPOINT ============
// app.post('/api/process-document', async (req, res) => {
//   try {
//     const { fileName, fileDataUri, userId } = req.body;
    
//     if (!fileDataUri || !userId) {
//       return res.status(400).json({ error: 'Missing required fields' });
//     }
    
//     // Extract base64 data
//     const base64Data = fileDataUri.split(',')[1];
    
//     // Process with Gemini Vision
//     const prompt = `
// Analyze this document and extract all information. Identify the document type precisely.

// Tasks:
// 1. Identify the specific document type (e.g., "Aadhaar Card", "Resume", "PAN Card", "10th Marksheet", "12th Marksheet", "Degree Certificate")
// 2. Extract ALL text and data as key-value pairs
// 3. Categorize into profile section: identity, education, career, financial, or other
// 4. Provide confidence score (0-1)

// Return ONLY a JSON object with this structure:
// {
//   "documentType": "specific type",
//   "profileSection": "section name",
//   "confidence": 0.95,
//   "extractedData": {
//     "field1": "value1",
//     "field2": "value2"
//   }
// }`;

//     const image = {
//       inlineData: {
//         data: base64Data,
//         mimeType: fileDataUri.split(';')[0].split(':')[1]
//       }
//     };
    
//     const result = await model.generateContent([prompt, image]);
//     const response = result.response.text();
    
//     // Parse the response
//     let documentData;
//     try {
//       const jsonMatch = response.match(/\{[\s\S]*\}/);
//       documentData = JSON.parse(jsonMatch[0]);
//     } catch (e) {
//       console.error('Failed to parse Gemini response:', response);
//       throw new Error('Failed to parse document');
//     }
    
//     // Check for duplicates
//     const existingDoc = await userDocumentsCollection.findOne({
//       userId,
//       documentType: documentData.documentType
//     });
    
//     if (existingDoc) {
//       return res.json({
//         duplicate: true,
//         documentType: documentData.documentType
//       });
//     }
    
//     // Store in MongoDB
//     const documentRecord = {
//       userId,
//       name: fileName,
//       documentType: documentData.documentType,
//       profileSection: documentData.profileSection,
//       confidence: documentData.confidence,
//       extractedData: documentData.extractedData,
//       createdAt: new Date(),
//       fileDataUri: fileDataUri // Store the file data
//     };
    
//     await userDocumentsCollection.insertOne(documentRecord);
    
//     // Update user profile with extracted data
//     await updateUserProfile(userId, documentData.extractedData, documentData.profileSection);
    
//     res.json({
//       duplicate: false,
//       ...documentRecord
//     });
    
//   } catch (error) {
//     console.error('Document processing error:', error);
//     res.status(500).json({ error: 'Document processing failed' });
//   }
// });

// // ============ INTELLIGENT FORM FILLING ENDPOINT ============
// app.post('/api/intelligent-fill', async (req, res) => {
//   try {
//     const { page_url, fields, userProfile, userDocuments } = req.body;
    
//     // Check cache first
//     const cachedMapping = await formMappingsCollection.findOne({ page_url });
    
//     let fakeProfile = {};
//     let baseMapping = [];
    
//     if (cachedMapping) {
//       fakeProfile = cachedMapping.userProfile;
//       baseMapping = cachedMapping.mappedFields;
//     } else {
//       // Generate fake profile if not cached
//       const generated = await generateFakeProfile(fields, page_url);
//       fakeProfile = generated.userProfile;
//       baseMapping = generated.mappedFields;
      
//       // Cache it
//       await formMappingsCollection.updateOne(
//         { page_url },
//         { 
//           $set: {
//             page_url,
//             userProfile: fakeProfile,
//             mappedFields: baseMapping,
//             createdAt: new Date()
//           }
//         },
//         { upsert: true }
//       );
//     }
    
//     // Now use AI to replace fake values with real user data
//     const hasUserData = userProfile && Object.keys(userProfile).length > 0;
    
//     if (!hasUserData) {
//       // No user data, return fake profile
//       return res.json({
//         mappedFields: baseMapping,
//         usedRealData: false
//       });
//     }
    
//     // Use Gemini to intelligently replace fake values with real user values
//     const prompt = `
// You are an intelligent form filling assistant. Your task is to replace fake profile values with real user data.

// Form Fields to Fill:
// ${JSON.stringify(fields, null, 2)}

// Fake Profile (current mapping):
// ${JSON.stringify(fakeProfile, null, 2)}

// Real User Profile:
// ${JSON.stringify(userProfile, null, 2)}

// User's Documents Data:
// ${JSON.stringify(userDocuments.map(d => ({
//   type: d.documentType,
//   data: d.extractedData
// })), null, 2)}

// Current Field Mappings:
// ${JSON.stringify(baseMapping, null, 2)}

// Instructions:
// 1. For each field in the mapping, check if real user data exists
// 2. Replace fake values with real user values when available
// 3. Use document data to fill additional fields
// 4. Ensure dates are in correct format (DD/MM/YYYY or as required)
// 5. Keep fake values for fields where no real data exists
// 6. Return the updated mappings array

// Return ONLY a JSON object with structure:
// {
//   "mappedFields": [
//     {
//       "label": "field label",
//       "suggested_value": "real or fake value",
//       "selector_id": "...",
//       "selector_name": "...",
//       "selector_css": "...",
//       "status": "ready",
//       "input_type": "...",
//       "tag_name": "..."
//     }
//   ]
// }`;

//     const result = await chatModel.generateContent(prompt);
//     const response = result.response.text();
    
//     let intelligentMapping;
//     try {
//       const jsonMatch = response.match(/\{[\s\S]*\}/);
//       intelligentMapping = JSON.parse(jsonMatch[0]);
//     } catch (e) {
//       console.error('Failed to parse mapping response');
//       return res.json({
//         mappedFields: baseMapping,
//         usedRealData: false
//       });
//     }
    
//     res.json({
//       mappedFields: intelligentMapping.mappedFields,
//       usedRealData: true
//     });
    
//   } catch (error) {
//     console.error('Intelligent fill error:', error);
//     res.status(500).json({ error: 'Intelligent filling failed' });
//   }
// });

// // ============ HELPER FUNCTIONS ============
// async function generateFakeProfile(fields, page_url) {
//   const prompt = `
// You are a form-understanding AI that generates realistic Indian applicant data and a mapping for an autofill extension.

// Given:
// - The extracted form field JSON (each field has label, selector_id, selector_name, input_type, etc.)
// - The current page URL: ${page_url}

// Produce TWO things in JSON:
// 1️⃣ userProfile — a realistic, Indian-style applicant profile suitable for this form (names, DOB, email, mobile, etc.).
// 2️⃣ mappedFields — array of objects matching each field label to the correct value from userProfile. Each object must include:
//    - label
//    - suggested_value
//    - selector_id / selector_name / selector_css (copy from input JSON)
//    - status ("ready" if filled, "empty" otherwise)
//    - input_type, tag_name, options (if any)

// Rules:
// - All data must look authentically Indian.
// - Full names, father/mother names, etc. should be in Indian context.
// - Use "Ramesh Sharma", "Mahesh Sharma", "Sunita Sharma", "India", realistic mobile/email.
// - Use Indian date format DD/MM/YYYY or DD-MM-YYYY as needed.
// - Match dropdowns exactly (return option text that exists).
// - Do not output explanations — only the final JSON object.

// Example Output:
// {
//   "userProfile": {
//     "fullName": "Ramesh Sharma",
//     "dob": "15/08/1996",
//     "gender": "Male",
//     "fatherName": "Mahesh Sharma",
//     "motherName": "Sunita Sharma",
//     "email": "ramesh.sharma96@gmail.com",
//     "mobileNumber": "9876543210",
//     "password": "SecurePassword@2025",
//     "confirmPassword": "SecurePassword@2025"
//   },
//   "mappedFields": [
//     { "label": "Full Name", "suggested_value": "Ramesh Sharma" },
//     { "label": "Date of Birth", "suggested_value": "15/08/1996" },
//     { "label": "Gender", "suggested_value": "Male" }
//   ]
// }

// Now create the output for this form:
// ${JSON.stringify(fields, null, 2)}`;

//   const result = await chatModel.generateContent(prompt);
//   const response = result.response.text();
  
//   const jsonMatch = response.match(/\{[\s\S]*\}/);
//   return JSON.parse(jsonMatch[0]);
// }

// async function updateUserProfile(userId, extractedData, profileSection) {
//   const update = {};
//   update[`profile.${profileSection}`] = extractedData;
  
//   await userProfilesCollection.updateOne(
//     { userId },
//     { 
//       $set: update,
//       $currentDate: { lastUpdated: true }
//     },
//     { upsert: true }
//   );
// }

// // ============ USER DOCUMENTS ENDPOINTS ============
// app.get('/api/user/:userId/documents', async (req, res) => {
//   try {
//     const { userId } = req.params;
//     const documents = await userDocumentsCollection.find({ userId }).toArray();
//     res.json(documents);
//   } catch (error) {
//     console.error('Error fetching documents:', error);
//     res.status(500).json({ error: 'Failed to fetch documents' });
//   }
// });

// app.delete('/api/user/:userId/document/:documentId', async (req, res) => {
//   try {
//     const { userId, documentId } = req.params;
//     await userDocumentsCollection.deleteOne({ 
//       userId, 
//       _id: new ObjectId(documentId) 
//     });
//     res.json({ success: true });
//   } catch (error) {
//     console.error('Error deleting document:', error);
//     res.status(500).json({ error: 'Failed to delete document' });
//   }
// });

// // ============ ORIGINAL AUTO-MAP ENDPOINT (KEEP AS IS) ============
// app.post("/api/auto-map", async (req, res) => {
//   try {
//     const { page_url, fields } = req.body;

//     if (!page_url || !fields) {
//       return res.status(400).json({ error: "Missing 'page_url' or 'fields'" });
//     }

//     // Check cache first
//     const cachedMapping = await formMappingsCollection.findOne({ page_url });
    
//     if (cachedMapping) {
//       console.log("✅ Cached mapping found for:", page_url);
//       return res.json({ 
//         userProfile: cachedMapping.userProfile,
//         mappedFields: cachedMapping.mappedFields,
//         cached: true 
//       });
//     }

//     // Generate new mapping
//     console.log("⚙️ Generating new mapping for:", page_url);
//     const generated = await generateFakeProfile(fields, page_url);

//     // Store in MongoDB
//     const mappingDocument = {
//       page_url,
//       userProfile: generated.userProfile,
//       mappedFields: generated.mappedFields,
//       createdAt: new Date(),
//       updatedAt: new Date()
//     };

//     await formMappingsCollection.updateOne(
//       { page_url },
//       { $set: mappingDocument },
//       { upsert: true }
//     );

//     console.log("✅ Mapping saved to MongoDB for:", page_url);

//     return res.json({ 
//       userProfile: generated.userProfile,
//       mappedFields: generated.mappedFields,
//       cached: false 
//     });

//   } catch (err) {
//     console.error("❌ Error in auto-map:", err.message);
//     return res.status(500).json({ error: `Server error: ${err.message}` });
//   }
// });

// // Start server
// app.listen(port, () => {
//   console.log(`🚀 Enhanced FormFlow server running on http://localhost:${port}`);
//   console.log('📝 Available endpoints:');
//   console.log('   POST /api/chat - Chat with AI assistant');
//   console.log('   POST /api/process-document - Process and extract document data');
//   console.log('   POST /api/intelligent-fill - Fill forms with real user data');
//   console.log('   POST /api/auto-map - Generate fake profile (original)');
//   console.log('   GET  /api/user/:userId/documents - Get user documents');
// });