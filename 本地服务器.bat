@echo off
cd /d "%~dp0"
echo Starting local server at http://127.0.0.1:8788/
echo Open http://127.0.0.1:8788/ in your browser if it does not open automatically.
echo Close this window to stop the server.
start "" "http://127.0.0.1:8788/"
python -m http.server 8788 --bind 127.0.0.1
