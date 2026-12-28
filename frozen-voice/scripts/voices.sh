#!/bin/sh
# Local test fixtures only. Never copy these recordings into the static build.
set -eu
mkdir -p .cache/audio
voice() {
    say -v "$1" -r "$2" -o ".cache/audio/$3.wav" --data-format=LEI16@24000 "$4"
}
voice Samantha 138 samantha 'I will always remember the sound of your voice.'
voice Daniel 138 daniel 'I will always remember the sound of your voice.'
voice Whisper 123 whisper 'I will always remember the sound of your voice.'
voice Samantha 165 short 'Good night.'
voice Samantha 115 secret 'I have a secret to tell you.'
voice Fred 150 fred 'Hey there. How are you today?'
voice Alice 150 alice 'Il rumore della neve quando cade.'
