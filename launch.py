import socket, webbrowser, os
from server import web, make_app


def local_ip():
    try:
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            if ip.startswith(("192.168.", "10.", "172.")):
                return ip
    except OSError:
        pass
    return "127.0.0.1"


port = int(os.getenv("PORT", "8080"))
url = f"http://{local_ip()}:{port}/"


def announce(message):
    print(message, flush=True)
    print("Open on this PC and phones on the same Wi-Fi:", url, flush=True)
    print(
        "If unreachable, use your Wi-Fi IPv4 address from ipconfig instead.", flush=True
    )
    webbrowser.open(url)


if __name__ == "__main__":
    web.run_app(make_app(), host="0.0.0.0", port=port, print=announce)
