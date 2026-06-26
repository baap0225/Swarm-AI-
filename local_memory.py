import os
import logging
from typing import List, Dict, Any, Optional

def load_env_file():
    env_path = os.path.join(os.getcwd(), ".env")
    if os.path.exists(env_path):
        with open(env_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#"):
                    if "=" in line:
                        key, val = line.split("=", 1)
                        val = val.strip("'\"")
                        os.environ[key.strip()] = val

load_env_file()

try:
    from mem0 import Memory
    MEM0_AVAILABLE = True
except ImportError:
    MEM0_AVAILABLE = False

class LocalMemoryManager:
    """
    A 'Ghost Plugin' for personal efficiency.
    If mem0 is not installed or the directory is missing, it does nothing.
    """
    def __init__(self):
        self.enabled = MEM0_AVAILABLE and os.getenv("ENABLE_LOCAL_MEMORY") == "true"
        self.memory = None
        
        if self.enabled:
            try:
                # Store data in a local folder ignored by git
                db_path = os.path.join(os.getcwd(), "mem0_data")
                if not os.path.exists(db_path):
                    os.makedirs(db_path)
                
                config = {
                    "vector_store": {
                        "provider": "qdrant",
                        "config": {
                            "path": db_path,
                            "embedding_model_dims": 384,
                        }
                    },
                    "embedder": {
                        "provider": "huggingface",
                        "config": {
                            "model": "sentence-transformers/all-MiniLM-L6-v2"
                        }
                    },
                    "llm": {
                        "provider": "openai",
                        "config": {
                            "api_key": os.getenv("OPENROUTER_API_KEY"),
                            "openai_base_url": "https://openrouter.ai/api/v1",
                            "model": "deepseek/deepseek-chat"
                        }
                    }
                }
                self.memory = Memory.from_config(config)
                logging.info("Local Memory (mem0) initialized for personal efficiency.")
            except Exception as e:
                logging.error(f"Failed to initialize mem0: {e}")
                self.enabled = False

    def add_preference(self, text: str, user_id: str = "default_user"):
        """Store a personal preference or feedback."""
        if not self.enabled: return
        try:
            self.memory.add(text, user_id=user_id)
        except Exception as e:
            logging.error(f"Memory Add Error: {e}")

    def get_context(self, query: str, user_id: str = "default_user") -> str:
        """Retrieve relevant context for a query."""
        if not self.enabled: return ""
        try:
            results = self.memory.search(query, filters={"user_id": user_id})
            mem_list = []
            if isinstance(results, dict) and "results" in results:
                mem_list = results["results"]
            elif isinstance(results, list):
                mem_list = results
            
            if mem_list:
                # Combine top memories into a context string
                memories = [m['memory'] for m in mem_list[:3]]
                return "\n[Local Memory Context]: " + " | ".join(memories)
        except Exception as e:
            logging.error(f"Memory Search Error: {e}")
        return ""

    def should_skip_company(self, company_name: str) -> bool:
        """Check if a company was previously marked as 'bad fit'."""
        if not self.enabled: return False
        context = self.get_context(f"Is {company_name} a good fit?")
        return "bad fit" in context.lower() or "do not contact" in context.lower()

# Singleton instance
memory_manager = LocalMemoryManager()

if __name__ == "__main__":
    import argparse
    import sys
    # Configure basic logging to stderr so it doesn't pollute stdout (which we parse)
    logging.basicConfig(level=logging.ERROR, stream=sys.stderr)

    parser = argparse.ArgumentParser(description="Local Memory Manager CLI")
    parser.add_argument("action", choices=["add", "get"])
    parser.add_argument("text", help="Text to add or search query")
    parser.add_argument("--user_id", default="default_user", help="User ID")
    args = parser.parse_args()

    if args.action == "add":
        memory_manager.add_preference(args.text, user_id=args.user_id)
        # Output success to stdout
        print("Success: Memory added.")
    elif args.action == "get":
        context = memory_manager.get_context(args.text, user_id=args.user_id)
        # Print only the retrieved context to stdout
        print(context)

