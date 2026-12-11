"""Generates a realistic sales CSV to test the pipeline.   Usage: python scripts/generate_sample.py 2000 > data/sample.csv"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.demo import make_sample_df  # noqa: E402

make_sample_df(int(sys.argv[1]) if len(sys.argv) > 1 else 2000).to_csv(sys.stdout, index=False)
