"""Summarize long text with facebook/bart-large-cnn (map-reduce).

Uses the model directly (AutoTokenizer + BartForConditionalGeneration) instead
of the transformers "summarization" pipeline, which was removed in
transformers 5. This works on transformers 4 and 5.

LangChain's text splitter cuts long text into chunks.

Flow:
    split text -> summarize every chunk (map) -> join the summaries
    -> if still too long, repeat; otherwise that is the final summary

Usage:
    python summarize_langchain.py path/to/file.txt
"""

import sys

import torch
from langchain_text_splitters import RecursiveCharacterTextSplitter
from transformers import AutoTokenizer, BartForConditionalGeneration

MODEL_NAME = "facebook/bart-large-cnn"
CHUNK_SIZE = 3000      # characters (~750 tokens), safely under BART's 1024-token limit
CHUNK_OVERLAP = 200
MAX_ROUNDS = 5         # safety cap on reduce rounds

# Summary length presets (in tokens; roughly 0.75 words per token)
LENGTH_PRESETS = {
    "short": {"min_length": 30, "max_length": 100},
    "medium": {"min_length": 60, "max_length": 200},
    "long": {"min_length": 120, "max_length": 350},
}

device = "cuda" if torch.cuda.is_available() else "cpu"
tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
model = BartForConditionalGeneration.from_pretrained(MODEL_NAME).to(device)
model.eval()

splitter = RecursiveCharacterTextSplitter(
    chunk_size=CHUNK_SIZE,
    chunk_overlap=CHUNK_OVERLAP,
)


def _summarize_chunk(chunk: str, max_len: int, min_len: int) -> str:
    """Summarize one chunk, scaling the length limits down for short inputs."""
    inputs = tokenizer(
        chunk, return_tensors="pt", truncation=True, max_length=1024
    ).to(device)

    tokens = inputs["input_ids"].shape[1]
    max_len = max(10, min(max_len, int(tokens * 0.8)))
    min_len = max(5, min(min_len, int(tokens * 0.3)))
    min_len = min(min_len, max_len - 1)

    with torch.no_grad():
        output_ids = model.generate(
            **inputs,
            max_length=max_len,
            min_length=min_len,
            num_beams=4,
            length_penalty=2.0,
            no_repeat_ngram_size=3,
            early_stopping=True,
            do_sample=False,
        )
    return tokenizer.decode(output_ids[0], skip_special_tokens=True).strip()


def summarize(text: str, length: str = "medium") -> str:
    """Summarize text. length is 'short', 'medium', or 'long'."""
    if not text.strip():
        return ""

    preset = LENGTH_PRESETS.get(length, LENGTH_PRESETS["medium"])
    max_len, min_len = preset["max_length"], preset["min_length"]

    current = text
    for _ in range(MAX_ROUNDS):
        chunks = splitter.split_text(current)

        # Map: summarize each chunk
        partials = [_summarize_chunk(c, max_len, min_len) for c in chunks]
        current = " ".join(partials)

        # Done once the combined summaries fit in a single chunk
        if len(chunks) == 1:
            break
    return current


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("Usage: python summarize_langchain.py path/to/file.txt")
    with open(sys.argv[1], encoding="utf-8") as f:
        print(summarize(f.read()))
