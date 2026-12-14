# MovieLens Dataset (training input only)

Download **MovieLens 32M** (`ml-32m.zip`) from https://grouplens.org/datasets/movielens/
and extract these files here:

- movies.csv
- ratings.csv
- tags.csv
- links.csv

They are only needed to run `python train_models.py`; the deployed API reads the
generated artifacts in `data/models/engine.npz` and `data/processed/movies.csv.gz`.
See README.txt for the dataset licence (non-commercial use, attribution required).
