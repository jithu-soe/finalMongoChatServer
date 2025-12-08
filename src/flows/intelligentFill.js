// // ─────────────────────────────────────────────
// // File: src/flows/intelligentFill.js
// // ─────────────────────────────────────────────

// import { ai as aiFill } from '../ai/genkit.js';
// import { z as zFill } from 'genkit';

// export const IntelligentFillInputSchema = zFill.object({
//   fields: zFill.array(zFill.record(zFill.any())).describe('Extracted form fields.'),
//   fakeProfile: zFill.record(zFill.any()).describe('Fake baseline profile used to create base mapping.'),
//   baseMapping: zFill
//     .array(zFill.record(zFill.any()))
//     .describe('Baseline mapping from labels to fake values.'),
//   realUserProfile: zFill.record(zFill.any()).describe('Real user profile data.'),
//   userDocuments: zFill
//     .array(
//       zFill.object({
//         documentType: zFill.string(),
//         extractedData: zFill.record(zFill.any()),
//       }),
//     )
//     .describe('User documents and their extracted data.'),
// });

// export const IntelligentFillOutputSchema = zFill.object({
//   mappedFields: zFill
//     .array(
//       zFill.object({
//         label: zFill.string(),
//         suggested_value: zFill.any().optional(),
//         selector_id: zFill.string().optional(),
//         selector_name: zFill.string().optional(),
//         selector_css: zFill.string().optional(),
//         status: zFill.string().optional(),
//         input_type: zFill.string().optional(),
//         tag_name: zFill.string().optional(),
//         options: zFill.array(zFill.record(zFill.any())).optional(),
//       }),
//     )
//     .describe('Updated mapping using real user data where possible.'),
// });

// export const intelligentFillPrompt = aiFill.definePrompt({
//   name: 'intelligentFillPrompt',
//   input: { schema: IntelligentFillInputSchema },
//   output: { schema: IntelligentFillOutputSchema },
//   prompt: `You are an intelligent form filling assistant.

// You receive:
// - fields: the extracted form fields.
// - fakeProfile: baseline fake profile (ignore values when real data exists).
// - baseMapping: original mapping from fields → fake values.
// - realUserProfile: actual user data.
// - userDocuments: extracted data from structured documents (IDs, resumes, etc.).

// For each field in baseMapping:
// 1. Look at the field label, name, options, constraints.
// 2. If a matching value exists in realUserProfile or in any userDocuments, use that REAL value.
// 3. If no real value exists, keep the original fake suggested_value.
// 4. Ensure dates are in a valid format (DD/MM/YYYY or original field pattern).
// 5. For select dropdowns, suggested_value MUST match an available option.
// 6. Set status = "ready" if you filled it with a non-empty value, otherwise "empty".

// Return ONLY a JSON object with a 'mappedFields' array in the exact same order as baseMapping.`,
// });

// export const intelligentFillFlow = aiFill.defineFlow(
//   {
//     name: 'intelligentFillFlow',
//     inputSchema: IntelligentFillInputSchema,
//     outputSchema: IntelligentFillOutputSchema,
//   },
//   async (input) => {
//     const { output } = await intelligentFillPrompt(input);
//     return output;
//   },
// );

// export async function intelligentFill({ fields, fakeProfile, baseMapping, realUserProfile, userDocuments }) {
//   // Normalize docs to only what the flow expects
//   const normalizedDocs = (userDocuments || []).map((d) => ({
//     documentType: d.documentType,
//     extractedData: d.extractedData || {},
//   }));

//   return intelligentFillFlow({
//     fields,
//     fakeProfile,
//     baseMapping,
//     realUserProfile,
//     userDocuments: normalizedDocs,
//   });
// }







// ─────────────────────────────────────────────
// File: src/flows/intelligentFill.js
// ─────────────────────────────────────────────

// import { ai as aiFill } from '../ai/genkit.js';
// import { z as zFill } from 'genkit';

// //
// // ✅ FIX APPLIED:
// // - realUserProfile is OPTIONAL
// // - default is {}
// // - userDocuments stays required
// //
// export const IntelligentFillInputSchema = zFill.object({
//   fields: zFill
//     .array(zFill.record(zFill.any()))
//     .describe('Extracted form fields.'),

//   fakeProfile: zFill
//     .record(zFill.any())
//     .describe('Fake baseline profile used to create base mapping.'),

//   baseMapping: zFill
//     .array(zFill.record(zFill.any()))
//     .describe('Baseline mapping from labels to fake values.'),

//   // 🔥 FIXED HERE → optional + default({})
//   realUserProfile: zFill
//     .record(zFill.any())
//     .optional()
//     .default({})
//     .describe('Real user profile data (optional, fallback empty).'),

//   userDocuments: zFill
//     .array(
//       zFill.object({
//         documentType: zFill.string(),
//         extractedData: zFill.record(zFill.any()),
//       })
//     )
//     .describe('User documents and their extracted data.'),
// });

// export const IntelligentFillOutputSchema = zFill.object({
//   mappedFields: zFill
//     .array(
//       zFill.object({
//         label: zFill.string(),
//         suggested_value: zFill.any().optional(),
//         selector_id: zFill.string().optional(),
//         selector_name: zFill.string().optional(),
//         selector_css: zFill.string().optional(),
//         status: zFill.string().optional(),
//         input_type: zFill.string().optional(),
//         tag_name: zFill.string().optional(),
//         options: zFill.array(zFill.record(zFill.any())).optional(),
//       })
//     )
//     .describe('Updated mapping using real user data where possible.'),
// });

// export const intelligentFillPrompt = aiFill.definePrompt({
//   name: 'intelligentFillPrompt',
//   input: { schema: IntelligentFillInputSchema },
//   output: { schema: IntelligentFillOutputSchema },
//   prompt: `You are an intelligent form filling assistant.

// You receive:
// - fields: the extracted form fields.
// - fakeProfile: baseline fake profile.
// - baseMapping: original mapping from fields → fake values.
// - realUserProfile: actual user data (may be empty).
// - userDocuments: extracted data from real documents.

// IMPORTANT RULES (STRICT):
// 1. DO NOT create new fields.
// 2. DO NOT rename labels.
// 3. DO NOT output First Name, Last Name, or any field NOT in baseMapping.
// 4. DO NOT change selector_id, selector_name, selector_css, input_type, tag_name.
// 5. You MUST keep the EXACT SAME ARRAY LENGTH as baseMapping.
// 6. The ONLY thing you are allowed to modify is: suggested_value and status.

// For each field in baseMapping:
// - Use REAL values from userDocuments if applicable.
// - If no match is found, keep the fake suggested_value exactly as-is.
// - Dates must follow DD/MM/YYYY format.
// - For dropdowns, suggested_value MUST match one of the available options.
// - status = "ready" if filled, else "empty".

// Return ONLY:
// {
//   "mappedFields": [ ... ]
// }

// Where mappedFields is the SAME ordered array from baseMapping, only with updated suggested_value and status.
// `,

// });

// export const intelligentFillFlow = aiFill.defineFlow(
//   {
//     name: 'intelligentFillFlow',
//     inputSchema: IntelligentFillInputSchema,
//     outputSchema: IntelligentFillOutputSchema,
//   },
//   async (input) => {
//     const { output } = await intelligentFillPrompt(input);
//     return output;
//   }
// );

// //
// // 🔥 FIX: realUserProfile automatically defaults to {} if not provided
// //
// export async function intelligentFill({
//   fields,
//   fakeProfile,
//   baseMapping,
//   realUserProfile = {},
//   userDocuments,
// }) {
//   const normalizedDocs = (userDocuments || []).map((d) => ({
//     documentType: d.documentType,
//     extractedData: d.extractedData || {},
//   }));

//   return intelligentFillFlow({
//     fields,
//     fakeProfile,
//     baseMapping,
//     realUserProfile,
//     userDocuments: normalizedDocs,
//   });
// }















// // ─────────────────────────────────────────────
// // File: src/flows/intelligentFill.js
// // ─────────────────────────────────────────────

// import { ai as aiFill } from '../ai/genkit.js';
// import { z as zFill } from 'genkit';

// export const IntelligentFillInputSchema = zFill.object({
//   fields: zFill.array(zFill.record(zFill.any())).describe('Extracted form fields.'),
//   fakeProfile: zFill.record(zFill.any()).describe('Fake baseline profile.'),
//   baseMapping: zFill.array(zFill.record(zFill.any())).describe('Baseline mapping from labels → fake values.'),
//   realUserProfile: zFill.record(zFill.any()).describe('Real user profile data.'),
//   userDocuments: zFill.array(
//     zFill.object({
//       documentType: zFill.string(),
//       extractedData: zFill.record(zFill.any()),
//     })
//   )
// });

// export const IntelligentFillOutputSchema = zFill.object({
//   mappedFields: zFill.array(
//     zFill.object({
//       label: zFill.string(),
//       suggested_value: zFill.any().optional(),
//       selector_id: zFill.string().optional(),
//       selector_name: zFill.string().optional(),
//       selector_css: zFill.string().optional(),
//       status: zFill.string().optional(),
//       input_type: zFill.string().optional(),
//       tag_name: zFill.string().optional(),
//       options: zFill.array(zFill.record(zFill.any())).optional(),
//     })
//   )
// });

// // ================================================================
// // PROMPT — updated safe version
// // ================================================================
// export const intelligentFillPrompt = aiFill.definePrompt({
//   name: 'intelligentFillPrompt',
//   input: { schema: IntelligentFillInputSchema },
//   output: { schema: IntelligentFillOutputSchema },
//   prompt: `You are an intelligent form filling assistant.

// You receive:
// - fields: the extracted form fields.
// - fakeProfile: baseline fake profile.
// - baseMapping: original mapping from fields → fake values.
// - realUserProfile: actual user data (may be empty).
// - userDocuments: extracted data from real documents.

// IMPORTANT RULES (STRICT):
// 1. DO NOT create new fields.
// 2. DO NOT rename labels.
// 3. DO NOT output First Name, Last Name, or any field NOT in baseMapping.
// 4. DO NOT change selector_id, selector_name, selector_css, input_type, tag_name.
// 5. You MUST keep the EXACT SAME ARRAY LENGTH as baseMapping.
// 6. The ONLY thing you are allowed to modify is: suggested_value and status.

// For each field in baseMapping:
// - Use REAL values from userDocuments if applicable.
// - If no match is found, keep the fake suggested_value exactly as-is.
// - Dates must follow DD/MM/YYYY format.
// - For dropdowns, suggested_value MUST match one of the available options.
// - status = "ready" if filled, else "empty".

// Return ONLY:
// {
//   "mappedFields": [ ... ]
// }

// Where mappedFields is the SAME ordered array from baseMapping, only with updated suggested_value and status.
// `
// });

// // ================================================================
// // THE FLOW
// // ================================================================
// export const intelligentFillFlow = aiFill.defineFlow(
//   {
//     name: "intelligentFillFlow",
//     inputSchema: IntelligentFillInputSchema,
//     outputSchema: IntelligentFillOutputSchema,
//   },
//   async (input) => {
//     const { output } = await intelligentFillPrompt(input);
//     return output;
//   }
// );

// // ================================================================
// // MAIN FUNCTION WITH EXTREME LOGGING
// // ================================================================
// export async function intelligentFill({ fields, fakeProfile, baseMapping, realUserProfile, userDocuments }) {

//   const normalizedDocs = (userDocuments || []).map((d) => ({
//     documentType: d.documentType,
//     extractedData: d.extractedData || {},
//   }));

//   const llmInput = {
//     fields,
//     fakeProfile,
//     baseMapping,
//     realUserProfile,
//     userDocuments: normalizedDocs,
//   };

//   // ------------------------------
//   // DEBUG LOGGING
//   // ------------------------------
//   const jsonString = JSON.stringify(llmInput, null, 2);
//   const byteSize = Buffer.byteLength(jsonString, 'utf8');

//   console.log("\n=================== 🔍 GENKIT INTELLIGENT-FILL DEBUG ===================");

//   console.log("📌 Fields:", fields.length);
//   console.log("📌 Base Mapping:", baseMapping.length);
//   console.log("📌 Real Profile keys:", Object.keys(realUserProfile || {}).length);
//   console.log("📌 Documents:", normalizedDocs.length);

//   console.log("📏 JSON Size (bytes):", byteSize);
//   console.log("📐 Approx Token Count:", Math.floor(byteSize / 3.8)); // avg bytes/token

//   console.log("\n📄 First 2,000 chars of LLM input:");
//   console.log(jsonString.slice(0, 2000));

//   if (jsonString.length > 2000) {
//     console.log("\n... (truncated)");
//   }

//   console.log("=====================================================================\n");

//   // ------------------------------
//   // Run the actual flow
//   // ------------------------------
//   return intelligentFillFlow(llmInput);
// }












// // ================================================================
// // File: src/flows/intelligentFill.js  (UPDATED WITH LOGGING + FIXES)
// // ================================================================

// import { ai as aiFill } from '../ai/genkit.js';
// import { z as zFill } from 'genkit';

// // ================================================================
// // INPUT SCHEMA
// // ================================================================
// export const IntelligentFillInputSchema = zFill.object({
//   fields: zFill.array(zFill.record(zFill.any())).describe('Extracted form fields.'),
//   fakeProfile: zFill.record(zFill.any()).describe('Fake baseline profile.'),
//   baseMapping: zFill.array(zFill.record(zFill.any())).describe('Baseline mapping from labels → fake values.'),

//   // Optional + default — FIX FROM OLD VERSION
//   realUserProfile: zFill.record(zFill.any()).optional().default({}).describe('Real user profile data (optional).'),

//   userDocuments: zFill.array(
//     zFill.object({
//       documentType: zFill.string(),
//       extractedData: zFill.record(zFill.any()),
//     })
//   ).describe('User documents and extracted data.'),
// });

// // ================================================================
// // OUTPUT SCHEMA
// // ================================================================
// export const IntelligentFillOutputSchema = zFill.object({
//   mappedFields: zFill.array(
//     zFill.object({
//       label: zFill.string(),
//       suggested_value: zFill.any().optional(),
//       selector_id: zFill.string().optional(),
//       selector_name: zFill.string().optional(),
//       selector_css: zFill.string().optional(),
//       status: zFill.string().optional(),
//       input_type: zFill.string().optional(),
//       tag_name: zFill.string().optional(),
//       options: zFill.array(zFill.record(zFill.any())).optional(),
//     })
//   )
// });

// // ================================================================
// // PROMPT
// // ================================================================
// export const intelligentFillPrompt = aiFill.definePrompt({
//   name: 'intelligentFillPrompt',
//   input: { schema: IntelligentFillInputSchema },
//   output: { schema: IntelligentFillOutputSchema },
//   prompt: `You are an intelligent form filling assistant.

// You receive:
// - fields: the extracted form fields.
// - fakeProfile: baseline fake profile.
// - baseMapping: original mapping from fields → fake values.
// - realUserProfile: actual user data (may be empty).
// - userDocuments: extracted data from real documents.

// IMPORTANT RULES (STRICT):
// 1. DO NOT create new fields.
// 2. DO NOT rename labels.
// 3. DO NOT output First Name, Last Name, or any field NOT in baseMapping.
// 4. DO NOT change selector_id, selector_name, selector_css, input_type, tag_name.
// 5. You MUST keep the EXACT SAME ARRAY LENGTH as baseMapping.
// 6. The ONLY thing you are allowed to modify is: suggested_value and status.

// For each field in baseMapping:
// - Use REAL values from userDocuments if applicable.
// - If no match is found, keep the fake suggested_value exactly as-is.
// - Dates must follow DD/MM/YYYY format.
// - For dropdowns, suggested_value MUST match one of the available options.
// - status = "ready" if filled, else "empty".

// Return ONLY:
// {
//   "mappedFields": [ ... ]
// }

// Where mappedFields is the SAME ordered array from baseMapping, only with updated suggested_value and status.
// `
// });

// // ================================================================
// // FLOW
// // ================================================================
// export const intelligentFillFlow = aiFill.defineFlow(
//   {
//     name: 'intelligentFillFlow',
//     inputSchema: IntelligentFillInputSchema,
//     outputSchema: IntelligentFillOutputSchema,
//   },
//   async (input) => {
//     const { output } = await intelligentFillPrompt(input);
//     return output;
//   }
// );

// // ================================================================
// // MAIN FUNCTION WITH LOGGING
// // ================================================================
// export async function intelligentFill({ fields, fakeProfile, baseMapping, realUserProfile = {}, userDocuments }) {

//   const normalizedDocs = (userDocuments || []).map((d) => ({
//     documentType: d.documentType,
//     extractedData: d.extractedData || {},
//     // fileDataUri and other large blobs are intentionally NOT included
//   }));

//   const llmInput = {
//     fields,
//     fakeProfile,
//     baseMapping,
//     realUserProfile,
//     userDocuments: normalizedDocs,
//   };

//   // Logging
//   // Create safe version for logging (remove any large fields)
//   const safeInput = { ...llmInput };
//   safeInput.userDocuments = safeInput.userDocuments.map((d) => ({
//     documentType: d.documentType,
//     extractedData: d.extractedData,
//   }));

//   const jsonString = JSON.stringify(safeInput, null, 2);
//   const byteSize = Buffer.byteLength(jsonString, 'utf8');

//   console.log("\n=================== 🔍 GENKIT INTELLIGENT-FILL DEBUG ===================");
//   console.log("📌 Fields:", fields.length);
//   console.log("📌 Base Mapping:", baseMapping.length);
//   console.log("📌 Real Profile keys:", Object.keys(realUserProfile || {}).length);
//   console.log("📌 Documents:", normalizedDocs.length);
//   console.log("📏 JSON Size (bytes):", byteSize);
//   console.log("📐 Approx Token Count:", Math.floor(byteSize / 3.8));

//   console.log("\n📄 First 2,000 chars of LLM input:");
//   console.log(JSON.stringify(jsonString, null, 2));
//   if (jsonString.length > 2000) console.log("\n... (truncated)");
//   console.log("=====================================================================\n");

//   return intelligentFillFlow(safeInput);
// }














// // ================================================================
// // FIXED: src/flows/intelligentFill.js
// // ================================================================

// import { ai as aiFill } from '../ai/genkit.js';
// import { z as zFill } from 'genkit';

// // ================================================================
// // INPUT SCHEMA
// // ================================================================
// export const IntelligentFillInputSchema = zFill.object({
//   fields: zFill.array(zFill.record(zFill.any())).describe('Extracted form fields.'),
//   fakeProfile: zFill.record(zFill.any()).describe('Fake baseline profile.'),
//   baseMapping: zFill.array(zFill.record(zFill.any())).describe('Baseline mapping from labels → fake values.'),
//   realUserProfile: zFill.record(zFill.any()).optional().default({}).describe('Real user profile data (optional).'),
//   userDocuments: zFill.array(
//     zFill.object({
//       documentType: zFill.string(),
//       extractedData: zFill.record(zFill.any()),
//     })
//   ).describe('User documents and extracted data.'),
// });

// // ================================================================
// // OUTPUT SCHEMA
// // ================================================================
// export const IntelligentFillOutputSchema = zFill.object({
//   mappedFields: zFill.array(
//     zFill.object({
//       label: zFill.string(),
//       suggested_value: zFill.any().optional(),
//       selector_id: zFill.string().optional(),
//       selector_name: zFill.string().optional(),
//       selector_css: zFill.string().optional(),
//       status: zFill.string().optional(),
//       input_type: zFill.string().optional(),
//       tag_name: zFill.string().optional(),
//       options: zFill.array(zFill.record(zFill.any())).optional().nullable(),
//     })
//   )
// });

// // ================================================================
// // IMPROVED PROMPT
// // ================================================================
// export const intelligentFillPrompt = aiFill.definePrompt({
//   name: 'intelligentFillPrompt',
//   input: { schema: IntelligentFillInputSchema },
//   output: { schema: IntelligentFillOutputSchema },
//   prompt: `You are a form-filling AI. Your job is to replace FAKE placeholder values with REAL user data.

// ## TASK:
// Replace fake values in baseMapping with real values from userDocuments.extractedData.

// ## REAL USER DATA (from uploaded documents):
// {{#each userDocuments}}
// ### {{documentType}}:
// {{#each extractedData}}
// - {{@key}}: "{{this}}"
// {{/each}}

// {{/each}}

// ## FORM FIELDS TO FILL (currently has FAKE data):
// {{#each baseMapping}}
// {{@index}}. label: "{{label}}" | current_value: "{{suggested_value}}" | selector_id: "{{selector_id}}"
// {{/each}}

// ## FIELD MATCHING GUIDE:
// Use these mappings to match form labels with document fields:

// | Form Label Contains | Look for in extractedData |
// |---------------------|---------------------------|
// | "First Name" | First word of "name" |
// | "Last Name" | Last word of "name" |
// | "Full Name" | "name" (complete) |
// | "Middle Name" | Middle part of "name" (if 3+ words) |
// | "DOB", "Date of Birth" | "dob" |
// | "Mobile", "Phone" | "phone" or "mobile" |
// | "Email" | "email" |
// | "Aadhaar" | "aadhaarNumber" |
// | "Gender" | "gender" |
// | "Address" | "address" |
// | "Father" | "careOf" (remove "S/O" prefix) |

// ## RULES:
// 1. Keep EXACT same array length as baseMapping ({{baseMapping.length}} items)
// 2. Keep ALL properties unchanged EXCEPT suggested_value and status
// 3. Only replace suggested_value if you find a matching real value
// 4. If no match found, keep the original fake value
// 5. For "Confirm" fields (like "Confirm First Name"), use same value as the original field
// 6. Dates must be DD/MM/YYYY format
// 7. For dropdowns, suggested_value MUST match one of the options exactly
// 8. status = "ready" for all filled fields

// ## OUTPUT FORMAT:
// Return ONLY valid JSON:
// {
//   "mappedFields": [
//     {
//       "label": "First Name",
//       "suggested_value": "Guguloth",  // <-- REAL value from documents
//       "selector_id": "fullname",
//       "selector_name": "fullname", 
//       "selector_css": "#fullname",
//       "status": "ready",
//       "input_type": "text",
//       "tag_name": "input",
//       "options": null
//     },
//     // ... rest of fields
//   ]
// }
// `
// });

// // ================================================================
// // FLOW
// // ================================================================
// export const intelligentFillFlow = aiFill.defineFlow(
//   {
//     name: 'intelligentFillFlow',
//     inputSchema: IntelligentFillInputSchema,
//     outputSchema: IntelligentFillOutputSchema,
//   },
//   async (input) => {
//     const { output } = await intelligentFillPrompt(input);
//     return output;
//   }
// );

// // ================================================================
// // MAIN FUNCTION
// // ================================================================
// export async function intelligentFill({ fields, fakeProfile, baseMapping, realUserProfile = {}, userDocuments }) {

//   // Normalize documents - only keep documentType and extractedData
//   const normalizedDocs = (userDocuments || []).map((d) => ({
//     documentType: d.documentType,
//     extractedData: d.extractedData || {},
//   }));

//   console.log("\n=================== 🔍 INTELLIGENT-FILL INPUT ===================");
//   console.log("📌 Base Mapping fields:", baseMapping.length);
//   console.log("📌 User Documents:", normalizedDocs.length);
  
//   // Log all available real data
//   normalizedDocs.forEach((doc, i) => {
//     console.log(`\n📄 Document ${i + 1}: ${doc.documentType}`);
//     Object.entries(doc.extractedData).forEach(([key, value]) => {
//       console.log(`   ${key}: ${value}`);
//     });
//   });
//   console.log("=================================================================\n");

//   const llmInput = {
//     fields,
//     fakeProfile,
//     baseMapping,
//     realUserProfile,
//     userDocuments: normalizedDocs,
//   };

//   const result = await intelligentFillFlow(llmInput);

//   // Log comparison
//   console.log("\n=================== 🟢 INTELLIGENT-FILL OUTPUT ===================");
//   let changedFields = [];
//   result.mappedFields.forEach((field, i) => {
//     const original = baseMapping[i];
//     if (original && field.suggested_value !== original.suggested_value) {
//       changedFields.push({
//         label: field.label,
//         fake: original.suggested_value,
//         real: field.suggested_value
//       });
//     }
//   });

//   if (changedFields.length > 0) {
//     console.log("✅ Fields replaced with REAL values:");
//     changedFields.forEach(f => {
//       console.log(`   ${f.label}: "${f.fake}" → "${f.real}"`);
//     });
//   } else {
//     console.log("⚠️ No fields were changed! Check if document data matches form fields.");
//   }
//   console.log("===================================================================\n");

//   return result;
// }
















// ********************************* it is working on ibps   *********************************
// ****************************** failed on ssc (here it replaced fake values with actual values but green auto fill injection 0 filled)


// // ================================================================
// // FIXED: src/flows/intelligentFill.js
// // Simplified schema to avoid Gemini "nesting depth" error
// // ================================================================

// import { ai as aiFill } from '../ai/genkit.js';
// import { z as zFill } from 'genkit';

// // ================================================================
// // SIMPLIFIED INPUT SCHEMA
// // ================================================================
// export const IntelligentFillInputSchema = zFill.object({
//   baseMapping: zFill.array(zFill.any()).describe('Baseline mapping from labels → fake values.'),
//   userDocuments: zFill.array(zFill.any()).describe('User documents with extractedData.'),
// });

// // ================================================================
// // SIMPLIFIED OUTPUT SCHEMA - Avoid deep nesting!
// // ================================================================
// export const IntelligentFillOutputSchema = zFill.object({
//   mappedFields: zFill.array(zFill.any()).describe('Array of field objects with updated suggested_value')
// });

// // ================================================================
// // PROMPT
// // ================================================================
// export const intelligentFillPrompt = aiFill.definePrompt({
//   name: 'intelligentFillPrompt',
//   input: { schema: IntelligentFillInputSchema },
//   output: { schema: IntelligentFillOutputSchema },
//   prompt: `You are a form-filling AI. Replace FAKE placeholder values with REAL user data.

// ## REAL USER DATA (from uploaded documents):
// {{#each userDocuments}}
// ### {{documentType}}:
// {{#each extractedData}}
// - {{@key}}: "{{this}}"
// {{/each}}

// {{/each}}

// ## FORM FIELDS (currently has FAKE data):
// {{#each baseMapping}}
// {{@index}}. "{{label}}" → "{{suggested_value}}" (selector: {{selector_id}})
// {{/each}}

// ## FIELD MATCHING GUIDE:
// | Form Label Contains | Look for in extractedData |
// |---------------------|---------------------------|
// | "Name", "Full Name" | "name", "studentName" |
// | "First Name" | First word of name |
// | "Last Name", "Surname" | Last word of name |
// | "Father" | "fathersName", "fatherName" |
// | "Mother" | "mothersName", "motherName" |
// | "DOB", "Date of Birth" | "dateOfBirth", "dob" |
// | "Mobile", "Phone" | "phone", "mobile" |
// | "Email" | "email" |
// | "Aadhaar" | "aadhaarNo", "aadhaarNumber" |

// ## RULES:
// 1. Return EXACTLY {{baseMapping.length}} items (same as input)
// 2. Keep ALL properties unchanged EXCEPT suggested_value and status
// 3. Only replace suggested_value if you find matching real data
// 4. If no match, keep original fake value
// 5. Dates: DD/MM/YYYY format
// 6. For dropdowns, suggested_value MUST match one of the options
// 7. status = "ready" for filled fields

// ## OUTPUT:
// Return valid JSON with mappedFields array containing all fields with updated values:
// {
//   "mappedFields": [
//     {"label": "...", "suggested_value": "REAL_VALUE", "selector_id": "...", "selector_name": "...", "selector_css": "...", "status": "ready", "input_type": "...", "tag_name": "...", "options": ...},
//     ...
//   ]
// }
// `
// });

// // ================================================================
// // FLOW
// // ================================================================
// export const intelligentFillFlow = aiFill.defineFlow(
//   {
//     name: 'intelligentFillFlow',
//     inputSchema: IntelligentFillInputSchema,
//     outputSchema: IntelligentFillOutputSchema,
//   },
//   async (input) => {
//     const { output } = await intelligentFillPrompt(input);
//     return output;
//   }
// );

// // ================================================================
// // MAIN FUNCTION
// // ================================================================
// export async function intelligentFill({ fields, fakeProfile, baseMapping, realUserProfile = {}, userDocuments }) {

//   // Normalize documents
//   const normalizedDocs = (userDocuments || []).map((d) => ({
//     documentType: d.documentType,
//     extractedData: d.extractedData || {},
//   }));

//   // Simplify baseMapping - remove complex nested objects that cause issues
//   const simplifiedMapping = baseMapping.map(field => ({
//     label: field.label,
//     suggested_value: field.suggested_value,
//     selector_id: field.selector_id || '',
//     selector_name: field.selector_name || '',
//     selector_css: field.selector_css || '',
//     status: field.status || 'ready',
//     input_type: field.input_type || 'text',
//     tag_name: field.tag_name || 'input',
//     // Simplify options to just text values
//     options: field.options ? field.options.map(opt => 
//       typeof opt === 'object' ? (opt.text || opt.value || '') : opt
//     ) : null,
//   }));

//   console.log("\n=================== 🔍 INTELLIGENT-FILL INPUT ===================");
//   console.log("📌 Base Mapping fields:", simplifiedMapping.length);
//   console.log("📌 User Documents:", normalizedDocs.length);
  
//   normalizedDocs.forEach((doc, i) => {
//     console.log(`\n📄 Document ${i + 1}: ${doc.documentType}`);
//     Object.entries(doc.extractedData).forEach(([key, value]) => {
//       // Skip complex objects
//       if (typeof value !== 'object') {
//         console.log(`   ${key}: ${value}`);
//       }
//     });
//   });
//   console.log("=================================================================\n");

//   // Clean extractedData - remove complex nested objects
//   const cleanedDocs = normalizedDocs.map(doc => ({
//     documentType: doc.documentType,
//     extractedData: Object.fromEntries(
//       Object.entries(doc.extractedData).filter(([key, value]) => 
//         typeof value !== 'object' || value === null
//       )
//     )
//   }));

//   const llmInput = {
//     baseMapping: simplifiedMapping,
//     userDocuments: cleanedDocs,
//   };

//   try {
//     const result = await intelligentFillFlow(llmInput);

//     // Merge result back with original field properties
//     const mergedResult = result.mappedFields.map((field, i) => {
//       const original = baseMapping[i] || {};
//       return {
//         ...original,
//         suggested_value: field.suggested_value,
//         status: field.status || 'ready',
//       };
//     });

//     // Log comparison
//     console.log("\n=================== 🟢 INTELLIGENT-FILL OUTPUT ===================");
//     let changedFields = [];
//     mergedResult.forEach((field, i) => {
//       const original = baseMapping[i];
//       if (original && field.suggested_value !== original.suggested_value) {
//         changedFields.push({
//           label: field.label,
//           fake: original.suggested_value,
//           real: field.suggested_value
//         });
//       }
//     });

//     if (changedFields.length > 0) {
//       console.log("✅ Fields replaced with REAL values:");
//       changedFields.forEach(f => {
//         console.log(`   ${f.label}: "${f.fake}" → "${f.real}"`);
//       });
//     } else {
//       console.log("⚠️ No fields were changed!");
//     }
//     console.log("===================================================================\n");

//     return { mappedFields: mergedResult };

//   } catch (error) {
//     console.error("❌ LLM Error:", error.message);
    
//     // Fallback: return baseMapping unchanged
//     console.log("⚠️ Returning original baseMapping due to error");
//     return { mappedFields: baseMapping };
//   }
// }






























// ***************************************  last **************************************
// ================================================================
// FIXED: src/flows/intelligentFill.js  
// v2 - Properly preserves options from original baseMapping
// ================================================================

import { ai as aiFill } from '../ai/genkit.js';
import { z as zFill } from 'genkit';

// ================================================================
// SIMPLIFIED INPUT SCHEMA
// ================================================================
export const IntelligentFillInputSchema = zFill.object({
  baseMapping: zFill.array(zFill.any()).describe('Baseline mapping from labels → fake values.'),
  userDocuments: zFill.array(zFill.any()).describe('User documents with extractedData.'),
});

// ================================================================
// SIMPLIFIED OUTPUT SCHEMA
// ================================================================
export const IntelligentFillOutputSchema = zFill.object({
  mappedFields: zFill.array(zFill.any()).describe('Array of field objects with updated suggested_value')
});

// ================================================================
// PROMPT - Only asks for label, suggested_value, status
// ================================================================
export const intelligentFillPrompt = aiFill.definePrompt({
  name: 'intelligentFillPrompt',
  input: { schema: IntelligentFillInputSchema },
  output: { schema: IntelligentFillOutputSchema },
  prompt: `You are a form-filling AI. Replace FAKE placeholder values with REAL user data.

## REAL USER DATA (from uploaded documents):
{{#each userDocuments}}
### {{documentType}}:
{{#each extractedData}}
- {{@key}}: "{{this}}"
{{/each}}

{{/each}}

## FORM FIELDS TO UPDATE:
{{#each baseMapping}}
{{@index}}. label: "{{label}}" | fake_value: "{{suggested_value}}"
{{/each}}

## FIELD MATCHING GUIDE:
| Form Label Contains | Look for in extractedData |
|---------------------|---------------------------|
| "Name", "Full Name" | "name", "studentName" |
| "First Name" | First word of name |
| "Last Name", "Surname" | Last word of name |
| "Father" | "fathersName", "fatherName" |
| "Mother" | "mothersName", "motherName" |
| "DOB", "Date of Birth" | "dateOfBirth", "dob" |
| "Mobile", "Phone" | "phone", "mobile" |
| "Email" | "email" |
| "Aadhaar" | "aadhaarNo", "aadhaarNumber" |
| "Roll Number" | "rollNo" |
| "Year of Passing" | extract year from "examinationMonthYear" |
| "Board" | "board" |

## RULES:
1. Return EXACTLY {{baseMapping.length}} items
2. For each item, return: label, suggested_value, status
3. Replace suggested_value with REAL data if found, otherwise keep original
4. Dates: DD/MM/YYYY format
5. status = "ready" for all

## OUTPUT FORMAT:
{
  "mappedFields": [
    {"label": "Field Name", "suggested_value": "REAL_OR_FAKE_VALUE", "status": "ready"},
    ...
  ]
}
`
});

// ================================================================
// FLOW
// ================================================================
export const intelligentFillFlow = aiFill.defineFlow(
  {
    name: 'intelligentFillFlow',
    inputSchema: IntelligentFillInputSchema,
    outputSchema: IntelligentFillOutputSchema,
  },
  async (input) => {
    const { output } = await intelligentFillPrompt(input);
    return output;
  }
);

// ================================================================
// MAIN FUNCTION
// ================================================================
export async function intelligentFill({ fields, fakeProfile, baseMapping, realUserProfile = {}, userDocuments }) {

  // Normalize documents - only keep simple fields
  const normalizedDocs = (userDocuments || []).map((d) => ({
    documentType: d.documentType,
    extractedData: d.extractedData || {},
  }));

  console.log("\n=================== 🔍 INTELLIGENT-FILL INPUT ===================");
  console.log("📌 Base Mapping fields:", baseMapping.length);
  console.log("📌 User Documents:", normalizedDocs.length);
  
  normalizedDocs.forEach((doc, i) => {
    console.log(`\n📄 Document ${i + 1}: ${doc.documentType}`);
    Object.entries(doc.extractedData).forEach(([key, value]) => {
      if (typeof value !== 'object') {
        console.log(`   ${key}: ${value}`);
      }
    });
  });
  console.log("=================================================================\n");

  // Clean extractedData - remove complex nested objects
  const cleanedDocs = normalizedDocs.map(doc => ({
    documentType: doc.documentType,
    extractedData: Object.fromEntries(
      Object.entries(doc.extractedData).filter(([key, value]) => 
        typeof value !== 'object' || value === null
      )
    )
  }));

  // Simplify baseMapping for LLM (only send what's needed)
  const simplifiedMapping = baseMapping.map(field => ({
    label: field.label,
    suggested_value: field.suggested_value || '',
  }));

  const llmInput = {
    baseMapping: simplifiedMapping,
    userDocuments: cleanedDocs,
  };

  try {
    const result = await intelligentFillFlow(llmInput);

    // 🔥 CRITICAL: Merge LLM result back with ORIGINAL baseMapping
    // This preserves all the original properties (options, selectors, etc.)
    const mergedResult = baseMapping.map((originalField, i) => {
      const llmField = result.mappedFields[i] || {};
      
      return {
        // Keep ALL original properties
        ...originalField,
        // Only override suggested_value and status from LLM
        suggested_value: llmField.suggested_value !== undefined 
          ? llmField.suggested_value 
          : originalField.suggested_value,
        status: llmField.status || originalField.status || 'ready',
      };
    });

    // Log comparison
    console.log("\n=================== 🟢 INTELLIGENT-FILL OUTPUT ===================");
    let changedFields = [];
    mergedResult.forEach((field, i) => {
      const original = baseMapping[i];
      if (original && field.suggested_value !== original.suggested_value) {
        changedFields.push({
          label: field.label,
          fake: original.suggested_value,
          real: field.suggested_value
        });
      }
    });

    if (changedFields.length > 0) {
      console.log("✅ Fields replaced with REAL values:");
      changedFields.forEach(f => {
        console.log(`   ${f.label}: "${f.fake}" → "${f.real}"`);
      });
    } else {
      console.log("⚠️ No fields were changed!");
    }
    console.log("===================================================================\n");

    return { mappedFields: mergedResult };

  } catch (error) {
    console.error("❌ LLM Error:", error.message);
    console.log("⚠️ Returning original baseMapping due to error");
    return { mappedFields: baseMapping };
  }
}

