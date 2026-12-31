"""Download the Iraq extract of one Overture type straight from the public S3 bucket.
usage: fetch.py RELEASE THEME TYPE OUT_DIR [xmin ymin xmax ymax]"""
import sys, time
import pyarrow.dataset as ds, pyarrow.parquet as pq, pyarrow.fs as fs, pyarrow.compute as pc
rel, theme, typ, out = sys.argv[1:5]
x0, y0, x1, y1 = map(float, sys.argv[5:9]) if len(sys.argv) > 5 else (38.79, 29.05, 48.65, 37.39)
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", request_timeout=60, connect_timeout=20)
d = ds.dataset(f"overturemaps-us-west-2/release/{rel}/theme={theme}/type={typ}/", filesystem=s3, format="parquet")
b = lambda k: pc.field("bbox", k)
flt = (b("xmin") < x1) & (b("xmax") > x0) & (b("ymin") < y1) & (b("ymax") > y0)
t = time.time(); n = 0
path = f"{out}/{typ}.parquet"
with pq.ParquetWriter(path, d.schema, compression="zstd") as w:
    for batch in d.to_batches(filter=flt, batch_size=65536, fragment_readahead=8):
        if batch.num_rows:
            w.write_batch(batch); n += batch.num_rows
print(f"{typ}: {n} rows, {time.time()-t:.0f}s", flush=True)
