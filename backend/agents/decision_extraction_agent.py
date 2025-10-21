import google.generativeai as genai
from langchain.prompts import ChatPromptTemplate
from agents.base_agent import BaseAgent, AgentMessage
from typing import Dict, Any, List
import json
import re
import os

class DecisionExtractionAgent(BaseAgent):
    def __init__(self):
        super().__init__("decision_extractor", "Decision & Action Agent", "Decision and Action Item Specialist")
        # Configure Gemini API
        genai.configure(api_key=os.getenv("GOOGLE_API_KEY"))
        self.model = genai.GenerativeModel("gemini-2.0-flash")
        
        self.system_prompt = """You are an expert decision and action item extraction agent. Analyze the meeting text and extract decisions and action items with full conversational context.

IMPORTANT: You must respond with ONLY valid JSON, no additional text.

EXTRACT DECISIONS - Look for:
- EXPLICIT decisions: "we decided", "agreed on", "settled on", "finalized", "chosen"
- IMPLICIT agreements: When someone proposes and others agree/don't object
- CONVERSATIONAL commitments: "let's aim to...", "we'll plan...", followed by agreement
- TIMELINE decisions: When deadlines/dates are set and accepted by team
- ROLE assignments: When tasks are volunteered for or assigned
- PROCESS agreements: When team agrees on next steps or approaches
- WHO made the decision or suggestion
- WHO asked the question that led to the decision

IMPLICIT DECISION PATTERNS:
- "Let's aim to X" + team agreement = Decision to do X
- "I'll do Y by Z" + no objection = Decision that person handles Y by Z  
- "Should be ready by X" + acceptance = Decision on timeline X
- "We'll plan Z after Y" + agreement = Decision on sequence Y→Z

EXTRACT ACTION ITEMS - Look for:
- Task assignments: "I'll handle", "X will take care of", "assigned to"
- Commitments: "I can do", "I'll reach out", "will coordinate"
- Responsibilities: who will do what and by when
- Follow-ups and deadlines
- WHO assigned the task or WHO volunteered

CONVERSATIONAL CONTEXT RULES:
- Always capture WHO said what (speaker names from timestamps or conversation)
- Include WHO asked questions and WHO responded
- Preserve cause-effect relationships (Question → Answer → Decision)
- Note WHO suggested ideas and WHO agreed/disagreed

EXAMPLES OF IMPLICIT DECISIONS:
- "Let's aim to close all fixes by tomorrow evening" + team says "works for me", "sounds good" = DECISION: Team agreed to complete all fixes by tomorrow evening
- "I'll optimize the API response time" (volunteered task) = DECISION: Kiran will handle API optimization
- "We'll plan a demo after that" + no objections = DECISION: Team decided to plan demo after fixes are complete

Return ONLY this JSON format (no extra text):
{
    "decisions": [
        {
            "decision": "Team agreed to close all fixes by tomorrow evening",
            "context": "Ananya proposed closing all fixes by tomorrow evening. Kiran, Rohit, and Meera all agreed."
        },
        {
            "decision": "Team decided to plan internal demo after fixes are complete", 
            "context": "Ananya suggested planning a small internal demo after all fixes are closed. Team agreed."
        }
    ],
    "action_items": [
        {
            "task": "Optimize API response time for profile page",
            "assigned_to": "Kiran",
            "deadline": "Not specified",
            "context": "Meera reported slow profile page loading. Kiran said he'll look into optimizing the API response time."
        }
    ]
}"""
        
    async def process(self, input_data: str, context: Dict[str, Any] = None) -> AgentMessage:
        self.logger.info("Starting decision and action item extraction")
        
        try:
            # Create the prompt
            full_prompt = f"{self.system_prompt}\n\nMeeting text to analyze:\n{input_data}"
            
            # Generate response using Gemini
            response = self.model.generate_content(full_prompt)
            response_text = response.text.strip()
            
            # Clean up the response to extract JSON
            if "```json" in response_text:
                # Extract JSON from code blocks
                json_start = response_text.find("```json") + 7
                json_end = response_text.find("```", json_start)
                response_text = response_text[json_start:json_end].strip()
            elif "```" in response_text:
                # Extract from generic code blocks
                json_start = response_text.find("```") + 3
                json_end = response_text.find("```", json_start)
                response_text = response_text[json_start:json_end].strip()
            
            # Try to find JSON if mixed with text
            if "{" in response_text and "}" in response_text:
                start_idx = response_text.find("{")
                end_idx = response_text.rfind("}") + 1
                response_text = response_text[start_idx:end_idx]
            
            # Parse JSON response
            extracted_data = json.loads(response_text)
            
            # Ensure proper structure
            if not isinstance(extracted_data, dict):
                extracted_data = {"decisions": [], "action_items": []}
            if "decisions" not in extracted_data:
                extracted_data["decisions"] = []
            if "action_items" not in extracted_data:
                extracted_data["action_items"] = []
            
            decisions_count = len(extracted_data.get("decisions", []))
            actions_count = len(extracted_data.get("action_items", []))
            
            self.logger.info(f"Extracted {decisions_count} decisions and {actions_count} action items")
            
            return self.create_message(
                content=json.dumps(extracted_data, indent=2),
                message_type="extraction_complete",
                metadata={
                    "decisions_count": decisions_count,
                    "action_items_count": actions_count,
                    "assigned_items": len([item for item in extracted_data.get("action_items", []) 
                                         if item.get("assigned_to", "").lower() != "unassigned"])
                }
            )
            
        except json.JSONDecodeError as e:
            self.logger.error(f"JSON parsing failed. Raw response: {response.text[:200]}...")
            # Fallback: create empty structure
            fallback_data = {"decisions": [], "action_items": []}
            return self.create_message(
                content=json.dumps(fallback_data, indent=2),
                message_type="extraction_complete",
                metadata={"error_type": "json_parse_error", "fallback_used": True}
            )
        except Exception as e:
            self.logger.error(f"Decision extraction failed: {str(e)}")
            # Fallback: create empty structure
            fallback_data = {"decisions": [], "action_items": []}
            return self.create_message(
                content=json.dumps(fallback_data, indent=2),
                message_type="extraction_complete",
                metadata={"error_type": "extraction_error", "fallback_used": True}
            )