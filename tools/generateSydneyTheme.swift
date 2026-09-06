import AVFoundation
import AudioToolbox
import Foundation

// A small, deterministic score for the Sydney harbour theme. It deliberately uses the
// system General MIDI bank so the repository can regenerate the candidate without a
// third-party account or a copyrighted sample pack.

let projectRoot = URL(fileURLWithPath: #filePath)
  .deletingLastPathComponent()
  .deletingLastPathComponent()
let outputURL = projectRoot.appendingPathComponent("public/audio/themes/sydney/day-candidate.wav")
let soundBankURL = URL(
  fileURLWithPath: "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls"
)

let tempo = 92.0
let barBeats = 4.0
let barCount = 32
let totalBeats = Double(barCount) * barBeats
let tailSeconds = 2.5
let totalSeconds = totalBeats * 60.0 / tempo + tailSeconds

struct Note {
  let beat: Double
  let duration: Double
  let key: UInt32
  let velocity: UInt32
}

struct Part {
  let program: UInt8
  let pan: Float
  let volume: Float
  let notes: [Note]
}

let chords: [[Int]] = [
  [48, 55, 64, 67, 71], // Cmaj7
  [43, 50, 59, 62, 69], // Gadd9
  [45, 52, 60, 64, 67], // Am7
  [41, 48, 57, 60, 64], // Fmaj7
]

func guitarPart() -> Part {
  var notes: [Note] = []
  let pattern = [0, 1, 2, 1, 3, 1, 4, 1]
  for bar in 0..<barCount {
    let chord = chords[bar % chords.count]
    let sectionLift = bar >= 16 && bar < 24 ? 8 : 0
    for step in 0..<8 {
      notes.append(
        Note(
          beat: Double(bar) * barBeats + Double(step) * 0.5,
          duration: 0.43,
          key: UInt32(chord[pattern[step]]),
          velocity: UInt32(45 + sectionLift + (step == 0 ? 7 : 0))
        )
      )
    }
  }
  return Part(program: 24, pan: -0.28, volume: 0.82, notes: notes) // nylon guitar
}

func bassPart() -> Part {
  var notes: [Note] = []
  for bar in 0..<barCount {
    let chord = chords[bar % chords.count]
    notes.append(Note(beat: Double(bar) * 4, duration: 1.8, key: UInt32(chord[0] - 12), velocity: 47))
    notes.append(Note(beat: Double(bar) * 4 + 2, duration: 1.65, key: UInt32(chord[1] - 12), velocity: 40))
  }
  return Part(program: 32, pan: 0, volume: 0.58, notes: notes) // acoustic bass
}

func stringsPart() -> Part {
  var notes: [Note] = []
  for bar in 4..<barCount {
    if bar >= 12 && bar < 16 { continue } // a short breathing section
    let chord = chords[bar % chords.count]
    let velocity: UInt32 = bar >= 24 ? 37 : 31
    for key in chord.suffix(3) {
      notes.append(Note(beat: Double(bar) * 4, duration: 3.82, key: UInt32(key), velocity: velocity))
    }
  }
  return Part(program: 48, pan: 0.22, volume: 0.46, notes: notes) // strings
}

let phraseA: [[(Double, Double, Int)]] = [
  [(0, 1, 64), (1, 0.5, 67), (1.5, 0.5, 69), (2, 1, 67), (3, 1, 64)],
  [(0, 1, 62), (1, 1, 64), (2, 0.5, 67), (2.5, 0.5, 69), (3, 1, 67)],
  [(0, 1.5, 69), (1.5, 0.5, 72), (2, 1, 71), (3, 1, 69)],
  [(0, 1, 67), (1, 0.5, 64), (1.5, 0.5, 62), (2, 2, 64)],
]

let phraseB: [[(Double, Double, Int)]] = [
  [(0, 0.5, 67), (0.5, 0.5, 69), (1, 1, 72), (2, 1, 71), (3, 1, 67)],
  [(0, 1, 69), (1, 0.5, 67), (1.5, 0.5, 64), (2, 2, 62)],
  [(0, 0.5, 64), (0.5, 0.5, 67), (1, 1, 69), (2, 1, 72), (3, 1, 76)],
  [(0, 1, 72), (1, 1, 69), (2, 0.5, 67), (2.5, 0.5, 64), (3, 1, 67)],
]

func melodyPart() -> Part {
  var notes: [Note] = []
  // Eight bars of instrumental introduction, A theme, a small rest, B theme, then A returns.
  for (startBar, phrase, velocity) in [(4, phraseA, 67), (16, phraseB, 72), (24, phraseA, 62)] {
    for repeatIndex in 0..<2 {
      for barOffset in 0..<4 {
        for event in phrase[barOffset] {
          notes.append(
            Note(
              beat: Double(startBar + repeatIndex * 4 + barOffset) * 4 + event.0,
              duration: event.1 * 0.92,
              key: UInt32(event.2 + (repeatIndex == 1 && startBar == 16 ? 12 : 0)),
              velocity: UInt32(velocity - repeatIndex * 4)
            )
          )
        }
      }
    }
  }
  return Part(program: 73, pan: 0.16, volume: 0.72, notes: notes) // flute
}

func marimbaPart() -> Part {
  var notes: [Note] = []
  for bar in 0..<barCount where bar < 8 || bar >= 20 {
    let chord = chords[bar % chords.count]
    for (offset, chordIndex) in [(0.0, 2), (1.5, 3), (2.5, 4), (3.25, 3)] {
      notes.append(
        Note(
          beat: Double(bar) * 4 + offset,
          duration: 0.32,
          key: UInt32(chord[chordIndex] + 12),
          velocity: UInt32(bar >= 24 ? 53 : 45)
        )
      )
    }
  }
  return Part(program: 12, pan: 0.34, volume: 0.60, notes: notes) // marimba
}

let parts = [guitarPart(), bassPart(), stringsPart(), melodyPart(), marimbaPart()]
let engine = AVAudioEngine()
let reverb = AVAudioUnitReverb()
reverb.loadFactoryPreset(.mediumHall)
reverb.wetDryMix = 18
engine.attach(reverb)
let ensembleMixer = AVAudioMixerNode()
engine.attach(ensembleMixer)

let format = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 2)!

let samplers = try parts.enumerated().map { partIndex, part -> AVAudioUnitSampler in
  let sampler = AVAudioUnitSampler()
  try sampler.loadSoundBankInstrument(
    at: soundBankURL,
    program: part.program,
    bankMSB: UInt8(kAUSampler_DefaultMelodicBankMSB),
    bankLSB: UInt8(kAUSampler_DefaultBankLSB)
  )
  sampler.globalTuning = 0
  engine.attach(sampler)
  let mixer = AVAudioMixerNode()
  mixer.pan = part.pan
  mixer.outputVolume = part.volume
  engine.attach(mixer)
  engine.connect(sampler, to: mixer, format: format)
  engine.connect(
    mixer,
    to: ensembleMixer,
    fromBus: 0,
    toBus: AVAudioNodeBus(partIndex),
    format: format
  )
  return sampler
}
engine.connect(ensembleMixer, to: reverb, format: format)
engine.connect(reverb, to: engine.mainMixerNode, format: format)
try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
try FileManager.default.createDirectory(
  at: outputURL.deletingLastPathComponent(),
  withIntermediateDirectories: true
)
try? FileManager.default.removeItem(at: outputURL)
let outputFile = try AVAudioFile(forWriting: outputURL, settings: format.settings)
let buffer = AVAudioPCMBuffer(
  pcmFormat: engine.manualRenderingFormat,
  frameCapacity: engine.manualRenderingMaximumFrameCount
)!
let totalFrames = AVAudioFramePosition(totalSeconds * format.sampleRate)

engine.prepare()
try engine.start()

struct ScheduledNoteEvent {
  let frame: AVAudioFramePosition
  let partIndex: Int
  let key: UInt8
  let velocity: UInt8
  let starts: Bool
}

let events = parts.enumerated().flatMap { partIndex, part in
  part.notes.flatMap { note -> [ScheduledNoteEvent] in
    let startSeconds = note.beat * 60.0 / tempo
    let endSeconds = (note.beat + note.duration) * 60.0 / tempo
    return [
      ScheduledNoteEvent(
        frame: AVAudioFramePosition(startSeconds * format.sampleRate),
        partIndex: partIndex,
        key: UInt8(note.key),
        velocity: UInt8(note.velocity),
        starts: true
      ),
      ScheduledNoteEvent(
        frame: AVAudioFramePosition(endSeconds * format.sampleRate),
        partIndex: partIndex,
        key: UInt8(note.key),
        velocity: 0,
        starts: false
      ),
    ]
  }
}.sorted {
  if $0.frame != $1.frame { return $0.frame < $1.frame }
  // Release the old note before retriggering the same pitch at an exact boundary.
  return !$0.starts && $1.starts
}

func render(_ requestedFrames: AVAudioFramePosition) throws {
  var remaining = requestedFrames
  while remaining > 0 {
    let frames = AVAudioFrameCount(
      min(AVAudioFramePosition(buffer.frameCapacity), remaining)
    )
    switch try engine.renderOffline(frames, to: buffer) {
    case .success, .insufficientDataFromInputNode:
      try outputFile.write(from: buffer)
      remaining -= AVAudioFramePosition(frames)
    case .cannotDoInCurrentContext:
      continue
    case .error:
      throw NSError(domain: "SydneyThemeRenderer", code: 1)
    @unknown default:
      throw NSError(domain: "SydneyThemeRenderer", code: 2)
    }
  }
}

var renderedFrame: AVAudioFramePosition = 0
var eventIndex = 0
while eventIndex < events.count {
  let eventFrame = events[eventIndex].frame
  if eventFrame > renderedFrame {
    try render(eventFrame - renderedFrame)
    renderedFrame = eventFrame
  }
  while eventIndex < events.count && events[eventIndex].frame == eventFrame {
    let event = events[eventIndex]
    if event.starts {
      samplers[event.partIndex].startNote(
        event.key,
        withVelocity: event.velocity,
        onChannel: 0
      )
    } else {
      samplers[event.partIndex].stopNote(event.key, onChannel: 0)
    }
    eventIndex += 1
  }
}
if renderedFrame < totalFrames {
  try render(totalFrames - renderedFrame)
}

engine.stop()
print(outputURL.path)
