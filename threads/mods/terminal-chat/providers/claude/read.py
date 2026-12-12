# Chat mode's log reader (reader.js) where there is no node: the same as read.cjs.
# python read.py <file> <tail|after|before> <a> <b> <most>
import os
import re
import sys

path, mode, a, b, most = sys.argv[1:]
a, b, most = int(a), int(b), int(most)
with open(path, "rb") as f:
    size = os.fstat(f.fileno()).st_size
    if mode == "tail":
        to, fr = size, max(0, size - most)
    elif mode == "after":
        fr = min(a, size)
        to = min(size, a + most)
    else:
        to = min(b, size)
        fr = max(0, to - most)
    f.seek(fr)
    buf = f.read(max(0, to - fr))
s, e = 0, len(buf)
if fr > 0 and mode != "after":
    i = buf.find(b"\n")
    s = e if i < 0 else i + 1
if mode == "after":
    j = buf.rfind(b"\n")
    e = 0 if j < 0 else j + 1
if s > e:
    s = e
out = re.sub(rb'"data":"[A-Za-z0-9+/=]{256,}"', b'"data":""', buf[s:e])
sys.stdout.buffer.write(("%d %d %d\n" % (size, fr + s, fr + e)).encode() + out)
