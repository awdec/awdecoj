buf = bytearray(300 * 1024 * 1024)
for idx in range(0, len(buf), 4096):
    buf[idx] = 1
print(buf[-1])
