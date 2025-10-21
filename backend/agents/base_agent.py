from abc import ABC, abstractmethod
from typing import Dict, Any, List
from pydantic import BaseModel
import logging

class AgentMessage(BaseModel):
    agent_id: str
    content: str
    message_type: str
    timestamp: str
    metadata: Dict[str, Any] = {}

class BaseAgent(ABC):
    def __init__(self, agent_id: str, name: str, role: str):
        self.agent_id = agent_id
        self.name = name
        self.role = role
        self.logger = logging.getLogger(f"Agent.{agent_id}")
        
    @abstractmethod
    async def process(self, input_data: str, context: Dict[str, Any] = None) -> AgentMessage:
        pass
    
    def create_message(self, content: str, message_type: str, metadata: Dict = None) -> AgentMessage:
        from datetime import datetime
        return AgentMessage(
            agent_id=self.agent_id,
            content=content,
            message_type=message_type,
            timestamp=datetime.now().isoformat(),
            metadata=metadata or {}
        )