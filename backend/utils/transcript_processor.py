import re
from typing import Dict, List, Tuple

class TranscriptProcessor:
    """Utility class to preprocess and normalize different transcript formats"""
    
    @staticmethod
    def detect_format(text: str) -> str:
        """Detect the format of the transcript"""
        # Check for timestamped format [00:00:00] Name:
        if re.search(r'\[\d{2}:\d{2}:\d{2}\]\s*\w+:', text):
            return "timestamped"
        
        # Check for simple name: format
        if re.search(r'^\w+:\s', text, re.MULTILINE):
            return "name_colon"
        
        # Check for bullet points
        if re.search(r'^[-*•]\s', text, re.MULTILINE):
            return "bullet_points"
        
        # Check for chat format Name (time):
        if re.search(r'\w+\s*\([^)]+\):', text):
            return "chat_log"
        
        return "paragraph"
    
    @staticmethod
    def normalize_transcript(text: str) -> str:
        """Normalize transcript to a consistent format"""
        format_type = TranscriptProcessor.detect_format(text)
        
        if format_type == "timestamped":
            return TranscriptProcessor._normalize_timestamped(text)
        elif format_type == "name_colon":
            return TranscriptProcessor._normalize_name_colon(text)
        elif format_type == "bullet_points":
            return TranscriptProcessor._normalize_bullets(text)
        elif format_type == "chat_log":
            return TranscriptProcessor._normalize_chat(text)
        else:
            return text  # Keep paragraph format as-is
    
    @staticmethod
    def _normalize_timestamped(text: str) -> str:
        """Convert [00:00:00] Name: format to clean format"""
        # Remove timestamps but keep names
        lines = []
        for line in text.split('\n'):
            # Match pattern [timestamp] Name: content
            match = re.match(r'\[[\d:]+\]\s*([A-Za-z]+):\s*(.+)', line.strip())
            if match:
                name, content = match.groups()
                lines.append(f"{name}: {content}")
            elif line.strip():
                lines.append(line.strip())
        
        return '\n'.join(lines)
    
    @staticmethod
    def _normalize_name_colon(text: str) -> str:
        """Already in Name: format, just clean up"""
        lines = []
        for line in text.split('\n'):
            if line.strip():
                lines.append(line.strip())
        return '\n'.join(lines)
    
    @staticmethod
    def _normalize_bullets(text: str) -> str:
        """Convert bullet points to sentences"""
        lines = []
        for line in text.split('\n'):
            # Remove bullet characters
            cleaned = re.sub(r'^[-*•]\s*', '', line.strip())
            if cleaned:
                lines.append(cleaned)
        
        return '\n'.join(lines)
    
    @staticmethod
    def _normalize_chat(text: str) -> str:
        """Convert Name (timestamp): to Name: format"""
        lines = []
        for line in text.split('\n'):
            # Match Name (timestamp): content
            match = re.match(r'([A-Za-z]+)\s*\([^)]+\):\s*(.+)', line.strip())
            if match:
                name, content = match.groups()
                lines.append(f"{name}: {content}")
            elif line.strip():
                lines.append(line.strip())
        
        return '\n'.join(lines)
    
    @staticmethod
    def extract_participants(text: str) -> List[str]:
        """Extract participant names from any format"""
        participants = set()
        
        # Timestamped format
        participants.update(re.findall(r'\[[\d:]+\]\s*([A-Za-z]+):', text))
        
        # Name: format
        participants.update(re.findall(r'^([A-Za-z]+):\s', text, re.MULTILINE))
        
        # Chat format
        participants.update(re.findall(r'([A-Za-z]+)\s*\([^)]+\):', text))
        
        return sorted(list(participants))
    
    @staticmethod
    def clean_content(text: str) -> str:
        """Clean up common transcript artifacts"""
        # Remove excessive whitespace
        text = re.sub(r'\s+', ' ', text)
        
        # Remove common filler words and sounds
        fillers = ['um', 'uh', 'ah', 'like', 'you know', 'so basically']
        for filler in fillers:
            text = re.sub(rf'\b{filler}\b', '', text, flags=re.IGNORECASE)
        
        # Clean up multiple spaces
        text = re.sub(r'\s+', ' ', text)
        
        return text.strip()