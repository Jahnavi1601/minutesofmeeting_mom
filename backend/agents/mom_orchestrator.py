from agents.base_agent import AgentMessage
from agents.summarization_agent import SummarizationAgent
from agents.decision_extraction_agent import DecisionExtractionAgent  
from agents.risk_assessment_agent import RiskAssessmentAgent
from agents.formatting_agent import FormattingAgent
from utils.transcript_processor import TranscriptProcessor
from typing import Dict, Any, List, AsyncGenerator
import asyncio
import logging
import json

class MoMOrchestrator:
    def __init__(self):
        self.logger = logging.getLogger("MoMOrchestrator")
        
        # Initialize all agents
        self.summarization_agent = SummarizationAgent()
        self.decision_agent = DecisionExtractionAgent()
        self.risk_assessment_agent = RiskAssessmentAgent()
        self.formatting_agent = FormattingAgent()
        
        # Agent execution order
        self.agent_pipeline = [
            ("summarization", self.summarization_agent),
            ("decision_extraction", self.decision_agent),
            ("risk_assessment", self.risk_assessment_agent),
            ("formatting", self.formatting_agent)
        ]
        
    async def process_meeting_text(self, raw_text: str, metadata: Dict[str, Any] = None) -> AsyncGenerator[AgentMessage, None]:
        """
        Process meeting text through the agent pipeline.
        Yields real-time updates from each agent for UI display.
        """
        self.logger.info("Starting agentic MoM generation process")
        
        # Preprocess and normalize the transcript
        transcript_format = TranscriptProcessor.detect_format(raw_text)
        normalized_text = TranscriptProcessor.normalize_transcript(raw_text)
        participants = TranscriptProcessor.extract_participants(raw_text)
        
        # Initialize context with metadata
        context = metadata or {}
        context["original_text"] = raw_text
        context["original_text_length"] = len(raw_text)
        context["transcript_format"] = transcript_format
        context["participants"] = participants
        
        # Use normalized text for processing
        processing_text = normalized_text
        
        # Storage for inter-agent communication
        agent_results = {}
        
        try:
            # Execute agents in sequence
            for stage_name, agent in self.agent_pipeline:
                self.logger.info(f"Executing {stage_name} stage with agent: {agent.name}")
                
                # Yield start message
                yield AgentMessage(
                    agent_id=agent.agent_id,
                    content=f"Starting {stage_name} process...",
                    message_type="agent_start",
                    timestamp=self._get_timestamp(),
                    metadata={"stage": stage_name, "agent_name": agent.name}
                )
                
                # Prepare input based on stage
                if stage_name == "summarization":
                    agent_input = processing_text
                    agent_context = context
                elif stage_name == "decision_extraction":
                    agent_input = processing_text
                    agent_context = {**context, "summary": agent_results.get("summarization", "")}
                elif stage_name == "risk_assessment":
                    agent_input = processing_text
                    agent_context = {**context, "summary": agent_results.get("summarization", "")}
                elif stage_name == "formatting":
                    agent_input = processing_text
                    agent_context = {
                        **context,
                        "summary": agent_results.get("summarization", ""),
                        "decisions_actions": agent_results.get("decision_extraction", "{}"),
                        "risk_assessment": agent_results.get("risk_assessment", "{}")
                    }
                
                # Execute agent
                result = await agent.process(agent_input, agent_context)
                
                # Store result for next agents
                agent_results[stage_name] = result.content
                
                # Yield result
                yield result
                
                # Add delay for UI visualization
                await asyncio.sleep(0.5)
            
            # Final success message
            yield AgentMessage(
                agent_id="orchestrator",
                content="MoM generation completed successfully!",
                message_type="pipeline_complete",
                timestamp=self._get_timestamp(),
                metadata={
                    "total_agents": len(self.agent_pipeline),
                    "final_mom_length": len(agent_results.get("formatting", ""))
                }
            )
            
        except Exception as e:
            self.logger.error(f"Pipeline execution failed: {str(e)}")
            yield AgentMessage(
                agent_id="orchestrator",
                content=f"Pipeline failed: {str(e)}",
                message_type="pipeline_error",
                timestamp=self._get_timestamp(),
                metadata={"error": str(e)}
            )
    
    async def get_final_mom(self, raw_text: str, metadata: Dict[str, Any] = None) -> str:
        """
        Get the final MoM without real-time updates (for direct API calls)
        """
        # Preprocess transcript
        transcript_format = TranscriptProcessor.detect_format(raw_text)
        normalized_text = TranscriptProcessor.normalize_transcript(raw_text)
        participants = TranscriptProcessor.extract_participants(raw_text)
        
        agent_results = {}
        context = metadata or {}
        context["original_text"] = raw_text
        context["transcript_format"] = transcript_format
        context["participants"] = participants
        
        # Execute pipeline with normalized text
        for stage_name, agent in self.agent_pipeline:
            if stage_name == "summarization":
                result = await agent.process(normalized_text, context)
            elif stage_name == "decision_extraction":
                result = await agent.process(normalized_text, {**context, "summary": agent_results.get("summarization", "")})
            elif stage_name == "risk_assessment":
                result = await agent.process(normalized_text, {**context, "summary": agent_results.get("summarization", "")})
            elif stage_name == "formatting":
                result = await agent.process(normalized_text, {
                    **context,
                    "summary": agent_results.get("summarization", ""),
                    "decisions_actions": agent_results.get("decision_extraction", "{}"),
                    "risk_assessment": agent_results.get("risk_assessment", "{}")
                })
            
            agent_results[stage_name] = result.content
        
        return agent_results.get("formatting", "Error: No MoM generated")
    
    def _get_timestamp(self) -> str:
        from datetime import datetime
        return datetime.now().isoformat()
    
    def get_agent_info(self) -> List[Dict[str, str]]:
        """Return information about all agents"""
        return [
            {
                "id": agent.agent_id,
                "name": agent.name,
                "role": agent.role,
                "stage": stage_name
            }
            for stage_name, agent in self.agent_pipeline
        ]