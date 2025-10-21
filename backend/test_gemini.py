import google.generativeai as genai
import os
from dotenv import load_dotenv

load_dotenv()

# Configure API
genai.configure(api_key=os.getenv("GOOGLE_API_KEY"))

print("Available models for your API key:")
try:
    models = genai.list_models()
    for model in models:
        if 'generateContent' in model.supported_generation_methods:
            print(f"- {model.name}")
except Exception as e:
    print(f"Error: {e}")

# Test the model we're using in our app
try:
    print("\nTesting gemini-2.0-flash...")
    model = genai.GenerativeModel("gemini-2.0-flash")
    response = model.generate_content("Hello, how are you?")
    print("✅ Success! This model works.")
    print(f"Response: {response.text[:100]}...")
except Exception as e:
    print(f"❌ Error: {e}")