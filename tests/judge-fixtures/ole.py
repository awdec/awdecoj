import sys

chunk = "x" * (1024 * 1024)
for _ in range(20):
    sys.stdout.write(chunk)
