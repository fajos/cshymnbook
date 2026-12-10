#!/usr/bin/env python3
"""
Convert a MIDI or MusicXML hymn score (public-domain or C&S organist recording)
into movable-do Tonic Sol-fa notation for `src/constants/hymnSolfaLibrary.ts`.

Requirements:
  pip install music21

Usage:
  python scripts/midi_to_solfa.py path/to/hymn.mid --hymn-id 65 --hymn-number "K&S 19" --tune "EVENTIDE"
"""

import argparse
import json
import sys

try:
    from music21 import converter, key, note
except ImportError:
    print("Error: music21 is required. Install with: pip install music21", file=sys.stderr)
    sys.exit(1)

SOLFA_CHROMATIC = {
    0: "d",
    1: "de",
    2: "r",
    3: "ma",
    4: "m",
    5: "f",
    6: "fe",
    7: "s",
    8: "la",
    9: "l",
    10: "ta",
    11: "t",
}


def pitch_to_solfa(p, tonic_midi: int) -> str:
    diff = p.midi - tonic_midi
    octave_shift = diff // 12
    degree = diff % 12
    syllable = SOLFA_CHROMATIC[degree]
    if octave_shift > 0:
        syllable += "'" * octave_shift
    elif octave_shift < 0:
        syllable += "," * (-octave_shift)
    return syllable


def extract_solfa(file_path: str) -> dict:
    score = converter.parse(file_path)
    analyzed_key = score.analyze("key")
    tonic_pitch = analyzed_key.tonic
    # Normalize reference tonic near middle C (C4 = 60)
    tonic_midi = 60 + tonic_pitch.pitchClass
    if tonic_midi > 67:
        tonic_midi -= 12

    # Take top melodic part (Soprano / Part 0)
    part = score.parts[0] if score.parts else score
    ts = part.recurse().getElementsByClass("TimeSignature").first()
    time_sig = ts.ratioString if ts else "4/4"

    measures = part.makeMeasures().getElementsByClass("Measure")
    lines = []
    current_line = []

    for idx, m in enumerate(measures):
        beats = []
        for el in m.notesAndRests:
            if isinstance(el, note.Note):
                beats.append(pitch_to_solfa(el.pitch, tonic_midi))
            elif el.isChord:
                beats.append(pitch_to_solfa(el.pitches[-1], tonic_midi))
            elif el.isRest:
                beats.append(" ")
        if beats:
            current_line.append(" : ".join(beats))
        if len(current_line) == 4 or idx == len(measures) - 1:
            if current_line:
                lines.append("| " + " | ".join(current_line) + " |")
                current_line = []

    if lines:
        lines[-1] = lines[-1][:-1] + "||"

    return {
        "keySignature": f"Key {analyzed_key.tonic.name} {analyzed_key.mode}",
        "timeSignature": time_sig,
        "solfaNotation": "\n".join(lines),
    }


def main():
    parser = argparse.ArgumentParser(description="Convert MIDI/MusicXML to Tonic Sol-fa JSON.")
    parser.add_argument("input_file", help="Path to .mid, .midi, .xml, or .mxl file")
    parser.add_argument("--hymn-id", type=int, default=0)
    parser.add_argument("--hymn-number", default="")
    parser.add_argument("--tune", default="")
    args = parser.parse_args()

    result = extract_solfa(args.input_file)
    output = {
        "hymnId": args.hymn_id,
        "hymnNumber": args.hymn_number,
        "tuneTitle": args.tune,
        **result,
    }
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
