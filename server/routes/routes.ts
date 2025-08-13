import express, { Router } from 'express'
import { Request, Response } from 'express'
import dotenv from 'dotenv'
import { GoogleGenerativeAI } from '@google/generative-ai'

dotenv.config();

const router: Router = express.Router();

const genAI = new GoogleGenerativeAI(process.env['GEMINI_API_KEY'] as string);

const sessions: {
    [sessionId: string]: {
        context: { language: string; topic: string; difficulty: string };
        messages: Array<{ role: "system" | "user" | "assistant"; content: string }>
    }
} = {};

// Gemini helper function
async function askGemini(messages: Array<{ role: string; content: string }>): Promise<string> {
    // Remove system role and prepend its content to the first user message
    let userMessages = messages.filter(m => m.role !== "system");
    const systemMsg = messages.find(m => m.role === "system");
    if (systemMsg) {
        if (userMessages.length > 0) {
            userMessages[0].content = `${systemMsg.content}\n\n${userMessages[0].content}`;
        } else {
            userMessages = [{ role: "user", content: systemMsg.content }];
        }
    }

    const geminiMessages = userMessages.map(m => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }]
    }));

    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    const result = await model.generateContent({ contents: geminiMessages });
    return result.response.text();
}

router.post('/message', async (req: Request, res: Response) => {
    const { sessionId, language, topic, difficulty, userMessage } = req.body.parameters;

    if (!sessionId) {
        return res.status(400).json({ error: `Missing sessionId. Start a new session first. ${req.body.sessionId}` });
    }

    // If it's a new session, initialize it
    if (!sessions[sessionId]) {
        if (!language || !topic || !difficulty) {
            return res.status(400).json({ error: "First request must include language, topic, and difficulty." });
        }

        sessions[sessionId] = {
            context: { language, topic, difficulty },
            messages: [
                {
                    role: "system",
                    content: `You are an AI interviewer. Conduct a mock coding interview with Leetcode-style problems on ${topic} in ${language} with ${difficulty} difficulty. 
                              Ask questions one by one. Provide real-time feedback after each response.`
                }
            ]
        };
    }

    // Retrieve session and context
    const session = sessions[sessionId];

    // Add user's response
    session.messages.push({ role: "user", content: userMessage });

    try {
        // Use the Gemini helper function
        const aiMessage = await askGemini(session.messages);

        // Add AI response to conversation
        session.messages.push({ role: "assistant", content: aiMessage });

        res.json({
            message: aiMessage,
            history: session.messages, // Send full chat history to frontend
            context: session.context // Send interview details
        });
    } catch (error) {
        console.error("Gemini API error:", error);
        res.status(500).json({ error: "Failed to generate interview response." });
    }
});

export default router;