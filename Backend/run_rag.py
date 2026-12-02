import asyncio
import os
import sys

# Ensure the app module can be found
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

from rag.document_builder import build_destination_document
from rag.chunker import chunk_destination_document
from rag.generator import embed_document_chunks, generate_grounded_response
from rag.vector_store import VectorStore
from rag.retriever import retrieve_context

async def run_genuine_rag(question: str, destination: str):
    print(f"Building destination document for {destination}...")
    document = await build_destination_document(destination, sequential=False, query=question)

    print("Chunking document...")
    chunks = chunk_destination_document(document)
    print(f"Created {len(chunks)} chunks.")

    print("Embedding chunks...")
    embedded_chunks = embed_document_chunks(chunks)

    vector_store = VectorStore()
    vector_store.add_documents(embedded_chunks)

    try:
        print("Retrieving context...")
        retrieved_chunks = retrieve_context(question, vector_store, top_k=5)

        print("Generating response...")
        answer = generate_grounded_response(question, retrieved_chunks)

        print("\n=== GENERATED ANSWER ===")
        print(answer)
        print("========================")
    finally:
        vector_store.clear()

if __name__ == "__main__":
    asyncio.run(run_genuine_rag("What are the best budget hotels in Rome?", "Rome"))
