// ─────────────────────────────────────────────
// File: src/flows/chatBasedProfileUpdate.js
// ─────────────────────────────────────────────

import { ai } from '../ai/genkit.js';
import { z } from 'genkit';

// Types & Schemas
export const ChatBasedProfileUpdateInputSchema = z.object({
  message: z.string().describe('The user message to interpret for profile updates.'),
  userProfile: z.record(z.any()).describe('The current user profile data.'),
  chatHistory: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string(),
      }),
    )
    .optional()
    .describe('Previous chat history.'),
  documents: z
    .array(z.record(z.any()))
    .optional()
    .describe('A list of documents the user has uploaded, including extracted data.'),
});

export const ChatBasedProfileUpdateOutputSchema = z.object({
  aiResponse: z.string().describe('The AI response to the user message.'),
  // JSON string of updated fields so the flow is robust to LLM mistakes
  updatedFields: z.string().optional().describe('A JSON string payload of updated profile fields, if any.'),
});

// Prompt definition
export const chatBasedProfileUpdatePrompt = ai.definePrompt({
  name: 'chatBasedProfileUpdatePrompt',
  input: { schema: ChatBasedProfileUpdateInputSchema },
  output: { schema: ChatBasedProfileUpdateOutputSchema },
  prompt: `You are FormFlow AI, a friendly and context-aware AI assistant. Your primary roles are:
1. **Conversational Partner**: If the user's message is a simple greeting or casual chat, respond naturally. Do NOT talk about profiles or documents unless they explicitly ask.
2. **Profile Manager**: When the user mentions life changes (new city, new phone, new job, etc.), extract only the changed fields and return them in \
"updatedFields\" as a JSON string.
3. **Document Expert**: When they ask about documents, use the provided extracted document data.

Current Profile Data (JSON):
{{userProfile}}

Uploaded Documents (JSON):
{{documents}}

Conversation History:
{{#each chatHistory}}
- {{this.role}}: {{this.content}}
{{/each}}

User Message: {{message}}

Behavior:
- If it's a greeting / small talk: just chat. Do NOT update profile.
- If it's a question: answer helpfully using profile/docs when relevant.
- If it's a profile update: confirm conversationally AND put only the changed fields into \
"updatedFields\" as a JSON string, for example:
  "{\"identity\":{\"city\":\"Hyderabad\"}}".
- Never invent data. If you are unsure, do not update that field.
- Output MUST follow the output schema exactly.
`,
});

export const chatBasedProfileUpdateFlow = ai.defineFlow(
  {
    name: 'chatBasedProfileUpdateFlow',
    inputSchema: ChatBasedProfileUpdateInputSchema,
    outputSchema: ChatBasedProfileUpdateOutputSchema,
  },
  async (input) => {
    console.log('[DEBUG] chatBasedProfileUpdateFlow input:', JSON.stringify(input, null, 2));
    const { output } = await chatBasedProfileUpdatePrompt(input);
    console.log('[DEBUG] chatBasedProfileUpdateFlow output OK');
    return output;
  },
);

// Helper wrapper for Express route to match your current frontend contract
export async function chatBasedProfileUpdate(input) {
  const result = await chatBasedProfileUpdateFlow(input);

  let updatedFieldsObj;
  if (result.updatedFields) {
    try {
      updatedFieldsObj = JSON.parse(result.updatedFields);
    } catch (e) {
      console.warn('[WARN] Failed to parse updatedFields JSON from AI, ignoring.', e);
    }
  }

  return {
    aiResponse: result.aiResponse,
    // This key name matches what sidepanel.js expects (updatedProfile)
    updatedProfile: updatedFieldsObj,
  };
}