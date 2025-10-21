import google.generativeai as genai
from langchain.prompts import ChatPromptTemplate
from agents.base_agent import BaseAgent, AgentMessage
from typing import Dict, Any, List
import json
import os

class RiskAssessmentAgent(BaseAgent):
    def __init__(self):
        super().__init__("risk_assessor", "Risk Assessment Agent", "Meeting Risk Analysis Specialist")
        # Configure Gemini API
        genai.configure(api_key=os.getenv("GOOGLE_API_KEY"))
        self.model = genai.GenerativeModel("gemini-2.0-flash")
        
        self.system_prompt = """You are an expert risk assessment agent specialized in analyzing meeting discussions to identify potential risks, concerns, and blockers. Your role is to:

1. Identify POTENTIAL RISKS from meeting discussions
2. Analyze CONCERNS raised by participants
3. Detect BLOCKERS or DEPENDENCIES that could cause delays
4. Assess RESOURCE CONSTRAINTS mentioned
5. Identify TIMELINE RISKS and deadline conflicts
6. Note TECHNICAL RISKS or challenges discussed
7. Highlight COMMUNICATION GAPS or unclear responsibilities

IMPORTANT: You must respond with ONLY valid JSON, no additional text.

ANALYZE CAREFULLY - Even seemingly normal meetings can have risks. Look for:
- ANY mention of deadlines or time pressure
- ANY technical challenges or unknowns  
- ANY resource limitations or dependencies
- ANY quality concerns or testing gaps
- ANY communication uncertainties

RISK CATEGORIES TO ANALYZE:
- **Timeline Risks**: Tight deadlines, unrealistic timelines, conflicting schedules
- **Resource Risks**: Lack of people, budget constraints, skill gaps
- **Technical Risks**: Complex implementations, untested technologies, dependencies
- **Communication Risks**: Unclear ownership, missing stakeholders, ambiguous requirements
- **External Risks**: Third-party dependencies, client expectations, market changes
- **Process Risks**: Missing approvals, incomplete documentation, workflow gaps

RISK SEVERITY LEVELS:
- **HIGH**: Critical issues that could stop project progress or cause major delays
- **MEDIUM**: Important concerns that need attention and mitigation
- **LOW**: Minor issues to monitor but unlikely to cause significant impact

LOOK FOR CONVERSATIONAL INDICATORS (BE SENSITIVE TO SUBTLE RISKS):
- Uncertainty phrases: "I'm not sure", "we need to figure out", "not clear", "unclear", "unsure", "maybe", "probably"
- Concern expressions: "I'm worried about", "this might be a problem", "could be challenging", "concerned", "issue", "problem"  
- Deadline pressures: "tight timeline", "not enough time", "rushing", "deadline", "due soon", "by tomorrow", "urgent"
- Resource mentions: "we don't have", "need more people", "budget constraints", "limited", "shortage", "capacity"
- Technical doubts: "this is complex", "never done this before", "might not work", "difficult", "challenging", "complicated"
- Dependency issues: "waiting for", "depends on", "blocked by", "need approval", "external dependency"
- Quality risks: "haven't tested", "might break", "not sure if it works", "quick fix", "temporary solution"
- Communication gaps: "haven't talked to", "need to check with", "not confirmed", "assumptions"

CONTEXT EXTRACTION:
- Always include WHO raised the concern or risk
- Note WHAT specifically is the risk
- Capture the CONTEXT of why it's a risk
- Include any MITIGATION suggestions made during the meeting

EXAMPLES OF RISKS TO IDENTIFY:
- "We need to finish this by tomorrow" → HIGH Timeline Risk
- "I'm not sure if the API will handle the load" → MEDIUM Technical Risk  
- "Haven't tested this feature yet" → MEDIUM Quality Risk
- "Need approval from client" → LOW External Risk
- "Only John knows how this works" → MEDIUM Resource Risk

Return ONLY this JSON format (no extra text):
{
    "risks": [
        {
            "risk": "Tight deadline for Cultural Festival may lead to rushed implementation",
            "severity": "HIGH",
            "category": "Timeline Risk",
            "context": "Ananya mentioned the cultural festival is next week, but several features still need completion. Team expressed concern about the tight timeline.",
            "raised_by": "Ananya",
            "mitigation_suggested": "Focus on core features first, defer nice-to-have features to post-festival"
        },
        {
            "risk": "API performance issues may affect user experience during high traffic",
            "severity": "MEDIUM", 
            "category": "Technical Risk",
            "context": "Kiran noted slow API response times. With cultural festival expecting high user traffic, performance could be impacted.",
            "raised_by": "Kiran",
            "mitigation_suggested": "Optimize API response times and implement caching"
        }
    ],
    "overall_risk_level": "MEDIUM",
    "key_concerns": "Timeline pressure and technical performance issues could impact festival launch quality"
}"""
        
    async def process(self, input_data: str, context: Dict[str, Any] = None) -> AgentMessage:
        self.logger.info("Starting risk assessment analysis")
        
        try:
            # Create the prompt
            full_prompt = f"{self.system_prompt}\n\nMeeting text to analyze for risks:\n{input_data}"
            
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
            risk_data = json.loads(response_text)
            
            # Ensure proper structure
            if not isinstance(risk_data, dict):
                risk_data = {"risks": [], "overall_risk_level": "LOW", "key_concerns": "No significant risks identified"}
            if "risks" not in risk_data:
                risk_data["risks"] = []
            if "overall_risk_level" not in risk_data:
                risk_data["overall_risk_level"] = "LOW"
            if "key_concerns" not in risk_data:
                risk_data["key_concerns"] = "No significant risks identified"
            
            risks_count = len(risk_data.get("risks", []))
            high_risk_count = len([r for r in risk_data.get("risks", []) if r.get("severity") == "HIGH"])
            
            self.logger.info(f"Identified {risks_count} risks ({high_risk_count} high severity)")
            
            return self.create_message(
                content=json.dumps(risk_data, indent=2),
                message_type="risk_assessment_complete",
                metadata={
                    "risks_count": risks_count,
                    "high_risk_count": high_risk_count,
                    "overall_risk_level": risk_data.get("overall_risk_level", "LOW"),
                    "categories_found": list(set([r.get("category", "Unknown") for r in risk_data.get("risks", [])]))
                }
            )
            
        except json.JSONDecodeError as e:
            self.logger.error(f"JSON parsing failed. Raw response: {response.text[:200]}...")
            # Fallback: create empty structure
            fallback_data = {
                "risks": [],
                "overall_risk_level": "LOW",
                "key_concerns": "Risk assessment could not be completed due to processing error"
            }
            return self.create_message(
                content=json.dumps(fallback_data, indent=2),
                message_type="risk_assessment_complete",
                metadata={"error_type": "json_parse_error", "fallback_used": True}
            )
        except Exception as e:
            self.logger.error(f"Risk assessment failed: {str(e)}")
            # Fallback: create empty structure
            fallback_data = {
                "risks": [],
                "overall_risk_level": "LOW", 
                "key_concerns": "Risk assessment could not be completed due to processing error"
            }
            return self.create_message(
                content=json.dumps(fallback_data, indent=2),
                message_type="risk_assessment_complete",
                metadata={"error_type": "risk_assessment_error", "fallback_used": True}
            )