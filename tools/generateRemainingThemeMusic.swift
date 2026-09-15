import AVFoundation
import AudioToolbox
import Foundation

let projectRoot = URL(fileURLWithPath: #filePath)
  .deletingLastPathComponent()
  .deletingLastPathComponent()
let soundBankURL = URL(
  fileURLWithPath: "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls"
)

struct Note {
  let beat: Double
  let duration: Double
  let key: UInt8
  let velocity: UInt8
}

struct Part {
  let program: UInt8
  let pan: Float
  let volume: Float
  let notes: [Note]
}

struct ThemeScore {
  let id: String
  let title: String
  let tempo: Double
  let beatsPerBar: Double
  let barCount: Int
  let reverbMix: Float
  let chords: [[Int]]
  let accompanimentProgram: UInt8
  let accompanimentPattern: [(Double, Int, Int)]
  let bassProgram: UInt8
  let padProgram: UInt8
  let leadProgram: UInt8
  let leadPhrase: [[(Double, Double, Int)]]
  let accentProgram: UInt8
  let accentPattern: [(Double, Int, Int)]
}

let scores: [ThemeScore] = [
  ThemeScore(
    id: "guangzhou",
    title: "珠江晨风",
    tempo: 88,
    beatsPerBar: 4,
    barCount: 24,
    reverbMix: 16,
    chords: [
      [50, 57, 62, 66, 69, 76], [47, 54, 59, 62, 66, 71],
      [43, 50, 55, 59, 62, 67], [45, 52, 57, 62, 64, 69],
    ],
    accompanimentProgram: 15, // dulcimer
    accompanimentPattern: [(0, 0, 0), (0.75, 2, 0), (1.5, 3, 0), (2.25, 4, 0), (3, 2, 1), (3.5, 3, 0)],
    bassProgram: 32,
    padProgram: 48,
    leadProgram: 73, // flute
    leadPhrase: [
      [(0, 1, 66), (1, 0.5, 69), (1.5, 0.5, 71), (2, 2, 74)],
      [(0, 0.5, 76), (0.5, 0.5, 74), (1, 1, 71), (2, 1, 69), (3, 1, 66)],
      [(0, 1.5, 69), (1.5, 0.5, 71), (2, 0.5, 74), (2.5, 0.5, 76), (3, 1, 74)],
      [(0, 1, 71), (1, 1, 69), (2, 2, 66)],
    ],
    accentProgram: 107, // koto-like pluck used sparingly
    accentPattern: [(0.5, 3, 1), (2.5, 2, 1)]
  ),
  ThemeScore(
    id: "paris",
    title: "塞纳河旋舞",
    tempo: 104,
    beatsPerBar: 3,
    barCount: 32,
    reverbMix: 13,
    chords: [
      [41, 48, 57, 60, 64, 69], [38, 45, 53, 57, 60, 65],
      [43, 50, 58, 62, 65, 70], [36, 43, 52, 58, 60, 64],
    ],
    accompanimentProgram: 26, // jazz guitar waltz pulse
    accompanimentPattern: [(0, 0, 0), (1, 2, 0), (1, 3, 0), (2, 2, 0), (2, 4, 0)],
    bassProgram: 32,
    padProgram: 48,
    leadProgram: 21, // accordion
    leadPhrase: [
      [(0, 1, 69), (1, 0.5, 72), (1.5, 0.5, 74), (2, 1, 72)],
      [(0, 1, 69), (1, 1, 65), (2, 1, 69)],
      [(0, 0.5, 70), (0.5, 0.5, 74), (1, 1, 77), (2, 1, 74)],
      [(0, 1, 72), (1, 0.5, 70), (1.5, 0.5, 69), (2, 1, 65)],
    ],
    accentProgram: 11, // vibraphone
    accentPattern: [(1.5, 3, 1)]
  ),
  ThemeScore(
    id: "egypt",
    title: "尼罗河金色微风",
    tempo: 94,
    beatsPerBar: 4,
    barCount: 24,
    reverbMix: 20,
    chords: [
      [38, 45, 50, 53, 57, 62], [36, 43, 48, 52, 55, 60],
      [34, 41, 46, 50, 53, 58], [33, 40, 45, 49, 52, 57],
    ],
    accompanimentProgram: 24, // nylon-string pluck
    accompanimentPattern: [(0, 0, 0), (0.5, 2, 0), (1.5, 3, 0), (2, 1, 0), (2.5, 4, 0), (3.5, 3, 0)],
    bassProgram: 32,
    padProgram: 51, // synth strings for warm desert air
    leadProgram: 72, // breathy flute
    leadPhrase: [
      [(0, 0.5, 62), (0.5, 0.5, 64), (1, 1, 65), (2, 0.5, 69), (2.5, 0.5, 70), (3, 1, 69)],
      [(0, 1, 67), (1, 1, 65), (2, 2, 64)],
      [(0, 0.5, 65), (0.5, 0.5, 69), (1, 1, 74), (2, 1, 72), (3, 1, 70)],
      [(0, 1, 69), (1, 0.5, 65), (1.5, 0.5, 64), (2, 1, 61), (3, 1, 62)],
    ],
    accentProgram: 104, // sitar-like colour, not the lead voice
    accentPattern: [(0.75, 2, 1), (2.75, 3, 1)]
  ),
  ThemeScore(
    id: "new-zealand",
    title: "南岛原野",
    tempo: 84,
    beatsPerBar: 4,
    barCount: 24,
    reverbMix: 24,
    chords: [
      [43, 50, 55, 59, 62, 66], [40, 47, 52, 55, 59, 64],
      [36, 43, 48, 52, 55, 60], [38, 45, 50, 55, 57, 62],
    ],
    accompanimentProgram: 25, // steel-string guitar
    accompanimentPattern: [(0, 0, 0), (0.5, 1, 0), (1, 2, 0), (1.5, 3, 0), (2, 1, 0), (2.5, 4, 0), (3, 2, 1), (3.5, 3, 0)],
    bassProgram: 32,
    padProgram: 48,
    leadProgram: 74, // recorder-like pastoral lead
    leadPhrase: [
      [(0, 1, 67), (1, 1, 71), (2, 0.5, 74), (2.5, 0.5, 76), (3, 1, 74)],
      [(0, 1.5, 71), (1.5, 0.5, 69), (2, 2, 67)],
      [(0, 0.5, 64), (0.5, 0.5, 67), (1, 1, 69), (2, 1, 71), (3, 1, 74)],
      [(0, 1, 72), (1, 1, 71), (2, 2, 67)],
    ],
    accentProgram: 40, // violin/fiddle response
    accentPattern: [(1.5, 4, 1), (3, 3, 1)]
  ),
  ThemeScore(
    id: "atoll-lagoon",
    title: "潟湖晴浪",
    tempo: 108,
    beatsPerBar: 4,
    barCount: 32,
    reverbMix: 12,
    chords: [
      [48, 55, 60, 64, 69, 72], [45, 52, 57, 60, 64, 69],
      [41, 48, 53, 57, 60, 65], [43, 50, 55, 59, 62, 67],
    ],
    accompanimentProgram: 12, // marimba
    accompanimentPattern: [(0, 0, 0), (0.75, 2, 0), (1.5, 3, 0), (2, 1, 0), (2.75, 4, 0), (3.5, 3, 1)],
    bassProgram: 33,
    padProgram: 89, // warm pad
    leadProgram: 114, // steel drums
    leadPhrase: [
      [(0, 0.5, 72), (0.5, 0.5, 76), (1, 1, 79), (2, 0.5, 81), (2.5, 0.5, 79), (3, 1, 76)],
      [(0, 1, 76), (1, 0.5, 72), (1.5, 0.5, 69), (2, 2, 72)],
      [(0, 0.5, 69), (0.5, 0.5, 72), (1, 0.5, 76), (1.5, 0.5, 79), (2, 1, 81), (3, 1, 79)],
      [(0, 1, 77), (1, 1, 76), (2, 0.5, 74), (2.5, 0.5, 71), (3, 1, 72)],
    ],
    accentProgram: 24,
    accentPattern: [(0.5, 3, 1), (2.5, 2, 1)]
  ),
  // 原创的琉球海岛民歌取向：两层三线琴拨奏、开放弦低音与克制木击。
  // 不使用既有民歌旋律、和声进行、录音或人声；它不是任何单一作品的仿作。
  ThemeScore(
    id: "coral-cove",
    title: "珊瑚秘湾 · 潮歌",
    tempo: 88,
    beatsPerBar: 4,
    barCount: 32,
    reverbMix: 15,
    chords: [
      // Root–fifth–octave voicings retain the unfilled air between plucks.
      [50, 57, 62, 64, 69, 74], [47, 54, 59, 62, 66, 71],
      [45, 52, 57, 59, 64, 69], [43, 50, 55, 57, 62, 67],
    ],
    accompanimentProgram: 106, // shamisen: closest General MIDI voice to a bright sanshin-like pluck
    accompanimentPattern: [
      (0, 0, 0), (0.5, 2, 0), (1, 3, 0), (1.5, 2, 0),
      (2, 0, 1), (2.5, 2, 0), (3, 4, 0), (3.5, 2, 0),
    ],
    bassProgram: 32,
    padProgram: 89, // only a quiet sea-air tail beneath the acoustic attack
    leadProgram: 106, // a second, higher shamisen phrase rather than a western flute lead
    leadPhrase: [
      [(0, 0.5, 69), (0.5, 0.5, 71), (1, 1, 74), (2, 0.5, 76), (2.5, 0.5, 74), (3, 1, 71)],
      [(0, 1, 69), (1, 0.5, 66), (1.5, 0.5, 64), (2, 0.5, 66), (2.5, 0.5, 69), (3, 1, 71)],
      [(0, 0.5, 71), (0.5, 0.5, 74), (1, 1, 76), (2, 0.5, 74), (2.5, 0.5, 71), (3, 1, 69)],
      [(0, 0.5, 67), (0.5, 0.5, 69), (1, 1, 71), (2, 0.5, 69), (2.5, 0.5, 67), (3, 1, 69)],
    ],
    accentProgram: 115, // woodblock: understated hand-percussion, never a pop drum kit
    accentPattern: [(0.5, 2, 0), (1.5, 3, 0), (2.5, 2, 0), (3.5, 4, 0)]
  ),
  // 美国西南部的峡谷地貌：不用“酒吧乡村乐队”的热闹节拍，也不借用任何原住民音乐
  // 符号。以 6/8 的慢行步伐、指弹木吉他和稀疏口琴，写出从高原望向河谷的日落感。
  ThemeScore(
    id: "red-rock-canyon",
    title: "红岩峡谷 · 日落回声",
    tempo: 92,
    beatsPerBar: 6,
    barCount: 24,
    reverbMix: 19,
    chords: [
      [38, 45, 50, 54, 57, 62], [43, 50, 55, 59, 62, 67],
      [35, 42, 47, 50, 54, 59], [45, 52, 57, 61, 64, 69],
    ],
    accompanimentProgram: 25, // steel-string guitar, a dry fingerpicked trail pulse
    accompanimentPattern: [
      (0, 0, 0), (0.5, 2, 0), (1.0, 3, 0), (1.5, 1, 0), (2.0, 2, 0), (2.5, 4, 0),
      (3.0, 0, 0), (3.5, 2, 0), (4.0, 3, 0), (4.5, 1, 0), (5.0, 2, 1), (5.5, 3, 0),
    ],
    bassProgram: 32,
    padProgram: 89, // restrained warm air, held back until the vista opens
    leadProgram: 22, // harmonica, used as a distant answer rather than a country lead
    leadPhrase: [
      [(0, 1.5, 62), (1.5, 0.75, 66), (2.5, 0.5, 69), (3, 1.5, 71), (4.5, 1.5, 69)],
      [(0, 1.5, 67), (1.5, 1.5, 66), (3, 1.5, 64), (4.5, 1.5, 62)],
      [(0, 0.75, 59), (0.75, 0.75, 62), (1.5, 1.5, 66), (3, 0.75, 69), (3.75, 0.75, 71), (4.5, 1.5, 69)],
      [(0, 1.5, 69), (1.5, 1.5, 66), (3, 1.5, 64), (4.5, 1.5, 62)],
    ],
    accentProgram: 105, // occasional banjo glint; never a driving bluegrass layer
    accentPattern: [(0.75, 3, 0), (3.75, 2, 1)]
  ),
]

func makeParts(for score: ThemeScore) -> [Part] {
  var accompaniment: [Note] = []
  var bass: [Note] = []
  var pads: [Note] = []
  var lead: [Note] = []
  var accents: [Note] = []

  for bar in 0..<score.barCount {
    let beat = Double(bar) * score.beatsPerBar
    let chord = score.chords[bar % score.chords.count]
    let lift = bar >= score.barCount * 2 / 3 ? 7 : 0

    for item in score.accompanimentPattern where item.0 < score.beatsPerBar {
      accompaniment.append(
        Note(
          beat: beat + item.0,
          duration: score.id == "paris" && item.0 > 0 ? 0.42 : 0.38,
          key: UInt8(chord[item.1] + item.2 * 12),
          velocity: UInt8(43 + lift + (item.0 == 0 ? 7 : 0))
        )
      )
    }

    bass.append(
      Note(beat: beat, duration: score.beatsPerBar * 0.44, key: UInt8(chord[0] - 12), velocity: 45)
    )
    bass.append(
      Note(
        beat: beat + score.beatsPerBar / 2,
        duration: score.beatsPerBar * 0.40,
        key: UInt8(chord[1] - 12),
        velocity: 38
      )
    )

    if bar >= 4 && !(bar >= score.barCount / 2 - 2 && bar < score.barCount / 2 + 2) {
      for key in chord.suffix(3) {
        pads.append(
          Note(
            beat: beat,
            duration: score.beatsPerBar * 0.94,
            key: UInt8(key),
            velocity: UInt8(26 + lift / 2)
          )
        )
      }
    }

    if bar < 4 || bar >= score.barCount / 2 {
      for item in score.accentPattern where item.0 < score.beatsPerBar {
        accents.append(
          Note(
            beat: beat + item.0,
            duration: 0.34,
            key: UInt8(chord[item.1] + item.2 * 12),
            velocity: UInt8(38 + lift)
          )
        )
      }
    }
  }

  let phraseStarts = [4, score.barCount / 2, score.barCount - 8]
  for (phraseIndex, startBar) in phraseStarts.enumerated() {
    for barOffset in 0..<score.leadPhrase.count {
      guard startBar + barOffset < score.barCount else { continue }
      for event in score.leadPhrase[barOffset] {
        lead.append(
          Note(
            beat: Double(startBar + barOffset) * score.beatsPerBar + event.0,
            duration: event.1 * 0.9,
            key: UInt8(event.2 + (phraseIndex == 1 && score.id != "paris" ? 0 : 0)),
            velocity: UInt8(62 + phraseIndex * 4)
          )
        )
      }
    }
  }

  let isCoralCove = score.id == "coral-cove"
  return [
    Part(program: score.accompanimentProgram, pan: -0.22, volume: isCoralCove ? 1.0 : 0.78, notes: accompaniment),
    Part(program: score.bassProgram, pan: 0, volume: isCoralCove ? 0.46 : 0.56, notes: bass),
    Part(program: score.padProgram, pan: 0.18, volume: isCoralCove ? 0.18 : 0.42, notes: pads),
    Part(program: score.leadProgram, pan: 0.16, volume: isCoralCove ? 0.86 : 0.72, notes: lead),
    Part(program: score.accentProgram, pan: 0.32, volume: isCoralCove ? 0.62 : 0.52, notes: accents),
  ]
}

struct ScheduledNoteEvent {
  let frame: AVAudioFramePosition
  let partIndex: Int
  let key: UInt8
  let velocity: UInt8
  let starts: Bool
}

func render(_ score: ThemeScore) throws {
  let parts = makeParts(for: score)
  let engine = AVAudioEngine()
  let reverb = AVAudioUnitReverb()
  reverb.loadFactoryPreset(.mediumHall)
  reverb.wetDryMix = score.reverbMix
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

  let outputURL = projectRoot.appendingPathComponent(
    "public/audio/themes/\(score.id)/day-candidate.wav"
  )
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

  let events = parts.enumerated().flatMap { partIndex, part in
    part.notes.flatMap { note -> [ScheduledNoteEvent] in
      let secondsPerBeat = 60.0 / score.tempo
      return [
        ScheduledNoteEvent(
          frame: AVAudioFramePosition(note.beat * secondsPerBeat * format.sampleRate),
          partIndex: partIndex,
          key: note.key,
          velocity: note.velocity,
          starts: true
        ),
        ScheduledNoteEvent(
          frame: AVAudioFramePosition((note.beat + note.duration) * secondsPerBeat * format.sampleRate),
          partIndex: partIndex,
          key: note.key,
          velocity: 0,
          starts: false
        ),
      ]
    }
  }.sorted {
    if $0.frame != $1.frame { return $0.frame < $1.frame }
    return !$0.starts && $1.starts
  }

  let musicSeconds = Double(score.barCount) * score.beatsPerBar * 60.0 / score.tempo
  let totalFrames = AVAudioFramePosition((musicSeconds + 2.5) * format.sampleRate)

  engine.prepare()
  try engine.start()

  func renderFrames(_ requestedFrames: AVAudioFramePosition) throws {
    var remaining = requestedFrames
    while remaining > 0 {
      let frameCount = AVAudioFrameCount(
        min(AVAudioFramePosition(buffer.frameCapacity), remaining)
      )
      switch try engine.renderOffline(frameCount, to: buffer) {
      case .success, .insufficientDataFromInputNode:
        try outputFile.write(from: buffer)
        remaining -= AVAudioFramePosition(frameCount)
      case .cannotDoInCurrentContext:
        continue
      case .error:
        throw NSError(domain: "ThemeMusicRenderer", code: 1)
      @unknown default:
        throw NSError(domain: "ThemeMusicRenderer", code: 2)
      }
    }
  }

  var renderedFrame: AVAudioFramePosition = 0
  var eventIndex = 0
  while eventIndex < events.count {
    let eventFrame = events[eventIndex].frame
    if eventFrame > renderedFrame {
      try renderFrames(eventFrame - renderedFrame)
      renderedFrame = eventFrame
    }
    while eventIndex < events.count && events[eventIndex].frame == eventFrame {
      let event = events[eventIndex]
      if event.starts {
        samplers[event.partIndex].startNote(event.key, withVelocity: event.velocity, onChannel: 0)
      } else {
        samplers[event.partIndex].stopNote(event.key, onChannel: 0)
      }
      eventIndex += 1
    }
  }
  if renderedFrame < totalFrames { try renderFrames(totalFrames - renderedFrame) }
  engine.stop()
  print("\(score.id): \(score.title) -> \(outputURL.path)")
}

let requestedIds = Set(CommandLine.arguments.dropFirst())
let selectedScores = requestedIds.isEmpty ? scores : scores.filter { requestedIds.contains($0.id) }
guard !selectedScores.isEmpty else {
  fputs("No matching theme ids.\n", stderr)
  exit(2)
}
for score in selectedScores { try render(score) }
