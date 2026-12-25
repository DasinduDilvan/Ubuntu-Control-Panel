"""Verify the local client socket belongs to this Linux user."""
import os


def same_user(client, server):
    if not client or not server or client[0] != "127.0.0.1":
        return False
    # Look up the client side of this exact established loopback connection.
    local = f"0100007F:{client[1]:04X}"
    remote = f"0100007F:{server[1]:04X}"
    try:
        with open("/proc/net/tcp") as sockets:
            for line in sockets:
                fields = line.split()
                if len(fields) > 7 and fields[1:4] == [local, remote, "01"]:
                    return fields[7] == str(os.getuid())
    except OSError:
        pass
    return False
