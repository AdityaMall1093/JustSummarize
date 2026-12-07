"""Summarize long text with facebook/bart-large-cnn (map-reduce).

BART is a seq2seq model, not an instruction-following LLM, so no prompt
is used: each chunk is passed straight to the model.

Flow:
    split text -> summarize every chunk (map) -> join the summaries
    -> if still too long, repeat; otherwise summarize once more (reduce)

Usage:
    python summarize_langchain.py path/to/file.txt
"""

import sys

from langchain_text_splitters import RecursiveCharacterTextSplitter
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

MODEL_NAME = "facebook/bart-large-cnn"
CHUNK_SIZE = 3000      # characters (~750 tokens), safely under BART's 1024-token limit
CHUNK_OVERLAP = 200
MAX_ROUNDS = 5         # safety cap on reduce rounds

# transformers v5 removed the "summarization" pipeline task, so load the
# seq2seq model and tokenizer directly.
model = AutoModelForSeq2SeqLM.from_pretrained(MODEL_NAME)
tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)

# Generation params for the summarization pipeline equivalent
_generate_kwargs = {
    "max_length": 150,
    "min_length": 40,
    "num_beams": 4,
    "length_penalty": 2.0,
    "no_repeat_ngram_size": 3,
}

# BART has a hard 1024-token input limit.
max_input = min(tokenizer.model_max_length or 1024, 1024)

splitter = RecursiveCharacterTextSplitter(
    chunk_size=CHUNK_SIZE,
    chunk_overlap=CHUNK_OVERLAP,
)


def _summarize_chunk(chunk: str) -> str:
    """Run one chunk through BART and return the generated text."""
    inputs = tokenizer(
        chunk,
        return_tensors="pt",
        truncation=True,
        max_length=max_input - 1,
    ).to(model.device)
    outputs = model.generate(**inputs, **_generate_kwargs)
    return tokenizer.decode(outputs[0], skip_special_tokens=True).strip()


def summarize(text: str) -> str:
    current = text
    for _ in range(MAX_ROUNDS):
        chunks = splitter.split_text(current)

        # Map: summarize each chunk
        partials = [_summarize_chunk(c) for c in chunks]
        current = " ".join(p.strip() for p in partials if p)

        # Done once the combined summaries fit in a single chunk
        if len(chunks) == 1:
            break
    return current


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("Usage: python summarize_langchain.py path/to/file.txt")
    with open(sys.argv[1], encoding="utf-8") as f:
        print(summarize(f.read()))
