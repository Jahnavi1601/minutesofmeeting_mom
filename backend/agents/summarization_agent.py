import google.generativeai as genai
from langchain.prompts import ChatPromptTemplate
from agents.base_agent import BaseAgent, AgentMessage
from typing import Dict, Any
import json
import os

class SummarizationAgent(BaseAgent):
    def __init__(self):
        super().__init__("summarizer", "Summary Agent", "Meeting Summarization Specialist")
        # Configure Gemini API
        genai.configure(api_key=os.getenv("GOOGLE_API_KEY"))
        # Configure the model
        self.model = genai.GenerativeModel("gemini-2.0-flash")
        
        self.system_prompt = """You are an expert meeting summarization agent. Your role is to:
        1. Read raw meeting transcripts/notes in ANY format
        2. Extract key discussion points WITH conversational context
        3. Identify main topics covered and WHO discussed them
        4. Create a concise, professional summary that preserves speaker interactions
        
        INPUT FORMATS YOU HANDLE:
        - Timestamped transcripts: [00:00:02] Name: text
        - Simple bullet points: - Person said...
        - Paragraph form: During the meeting...
        - Chat logs: Name (timestamp): message
        - Mixed formats: Any combination
        
        CONVERSATIONAL CONTEXT RULES:
        - Always mention WHO said what, asked questions, made suggestions
        - Preserve question-answer flow: "Shafi asked about X. Jahnavi responded that Y."
        - Include WHO made decisions: "Vimala suggested Z. Team agreed."
        - Show interactions: "When Shafi mentioned X, Jahnavi clarified Y"
        - Capture assignments: "Shafi asked Vimala to handle X"
        
        Focus on:
        - Main discussion themes with speaker attribution
        - WHO made important announcements and commitments
        - Key concerns raised by specific people
        - Overall meeting objectives and WHO contributed what
        
        IGNORE: Timestamps, formatting artifacts, filler words ("um", "ah")
        FOCUS ON: Content, decisions, commitments, speaker interactions, and conversational flow
        
        Example format:
        "Shafi started the meeting by asking about front-end progress. Jahnavi responded that the homepage is complete. When Shafi asked about mobile navigation, Jahnavi confirmed it was fixed. Vimala mentioned backend APIs are ready..."
        
        Provide a structured, professional summary that captures both the essence AND the conversational flow of the meeting."""
        
    async def process(self, input_data: str, context: Dict[str, Any] = None) -> AgentMessage:
        self.logger.info(f"Starting summarization process for {len(input_data)} characters")
        
        try:
            # Create the prompt
            full_prompt = f"{self.system_prompt}\n\nRaw meeting text: {input_data}"
            
            # Generate response using Gemini
            response = self.model.generate_content(full_prompt)
            
            summary = response.text.strip()
            
            self.logger.info("Summarization completed successfully")
            
            return self.create_message(
                content=summary,
                message_type="summary_complete",
                metadata={
                    "input_length": len(input_data),
                    "summary_length": len(summary),
                    "compression_ratio": round(len(summary) / len(input_data), 2)
                }
            )
            
        except Exception as e:
            self.logger.error(f"Summarization failed: {str(e)}")
            return self.create_message(
                content=f"Error in summarization: {str(e)}",
                message_type="error",
                metadata={"error_type": "summarization_error"}
            )