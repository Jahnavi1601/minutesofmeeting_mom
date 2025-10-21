from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import os
import json
import logging
from dotenv import load_dotenv
from agents.mom_orchestrator import MoMOrchestrator
from typing import Optional

# Load environment variables
load_dotenv()

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Initialize FastAPI app
app = FastAPI(
    title="Agentic MoM Generator",
    description="AI-powered Minutes of Meeting generator using multi-agent system",
    version="1.0.0"
)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow all origins for hackathon demo
    allow_credentials=False,  # Must be False when using allow_origins=["*"]
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

# Initialize orchestrator
orchestrator = MoMOrchestrator()

class MeetingInput(BaseModel):
    raw_text: str
    meeting_title: Optional[str] = "Team Meeting"
    attendees: Optional[str] = "To be filled"
    end_time: Optional[str] = "Not specified"
    next_meeting: Optional[str] = "To be scheduled"

class AgentStatus(BaseModel):
    agent_id: str
    content: str
    message_type: str
    timestamp: str
    metadata: dict

@app.get("/")
async def root():
    return {
        "message": "Agentic MoM Generator API",
        "version": "1.0.0",
        "agents": orchestrator.get_agent_info()
    }

@app.get("/agents")
async def get_agents():
    """Get information about all available agents"""
    return {
        "agents": orchestrator.get_agent_info(),
        "pipeline_stages": ["summarization", "decision_extraction", "risk_assessment", "formatting"]
    }

@app.post("/generate-mom-stream")
async def generate_mom_stream(meeting_data: MeetingInput):
    """
    Generate MoM with real-time agent updates (Server-Sent Events)
    """
    try:
        async def event_stream():
            async for agent_message in orchestrator.process_meeting_text(
                meeting_data.raw_text,
                {
                    "meeting_title": meeting_data.meeting_title,
                    "attendees": meeting_data.attendees, 
                    "end_time": meeting_data.end_time,
                    "next_meeting": meeting_data.next_meeting
                }
            ):
                # Convert to SSE format
                event_data = {
                    "agent_id": agent_message.agent_id,
                    "content": agent_message.content,
                    "message_type": agent_message.message_type,
                    "timestamp": agent_message.timestamp,
                    "metadata": agent_message.metadata
                }
                yield f"data: {json.dumps(event_data)}\n\n"
        
        return StreamingResponse(
            event_stream(),
            media_type="text/plain",
            headers={"Cache-Control": "no-cache", "Connection": "keep-alive"}
        )
        
    except Exception as e:
        logger.error(f"Stream generation failed: {str(e)}")
        raise HTTPException(status_code=500, detail=f"MoM generation failed: {str(e)}")

@app.post("/generate-mom")
async def generate_mom(meeting_data: MeetingInput):
    """
    Generate MoM directly (non-streaming)
    """
    try:
        final_mom = await orchestrator.get_final_mom(
            meeting_data.raw_text,
            {
                "meeting_title": meeting_data.meeting_title,
                "attendees": meeting_data.attendees,
                "end_time": meeting_data.end_time, 
                "next_meeting": meeting_data.next_meeting
            }
        )
        
        return {
            "success": True,
            "mom": final_mom,
            "metadata": {
                "input_length": len(meeting_data.raw_text),
                "output_length": len(final_mom)
            }
        }
        
    except Exception as e:
        logger.error(f"MoM generation failed: {str(e)}")
        raise HTTPException(status_code=500, detail=f"MoM generation failed: {str(e)}")

@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {
        "status": "healthy",
        "google_api_configured": bool(os.getenv("GOOGLE_API_KEY")),
        "agents_loaded": len(orchestrator.get_agent_info())
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)