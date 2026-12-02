#!/bin/zsh
cd -- "${0:A:h}"
exec "${HOME}/.local/bin/python3" start.py
