# Assets

This document describes the assets of the game: the restored assets, the assets from the 1995
game, the missing assets and the music recordings.

The text follows ASD-STE100 Simplified Technical English.

## 1. Restored assets

This rebuild restored these assets from the Wayback Machine:

- the 2017 versions of the interface images (logo, home background, dashboard, sprites, tiles),
- the Segoe UI web fonts that the style sheet uses,
- one Proxima Nova font file,
- two power-up frames of Maze 3.

All the other files were already in the repository. They are the same as the files on the
Wayback Machine.

## 2. Assets from the 1995 game

These assets come from the original 1995 Windows game:

- The classic-mode textures for Maze 2 and Maze 3 (`Images/Schemes/MAZE2/Retro/`,
  `Images/Schemes/MAZE3/Retro/`). They are decoded from `TEXT2.TEX` and `TEXT3.TEX`. The same
  decoder makes the Maze 1 set of the 2013 team exactly.
- The three songs: `sounds/Retro/music/MUSICn.mid`. These are lossless MIDI files from the `.MUZ`
  files. Refer to paragraph 3 for the recordings.
- The original sound-effect WAV files (`sounds/Retro/original-wav/`).
- `.ogg` versions of all the sounds.

Two classic-mode desktop icons are not from the 1995 game:

- syd.yt: the Internet Shortcut icon of Windows 98 (`url1`), from the Windows 98 icon set at
  <https://windowsicons.alexmeub.com/>.
- GitHub: the Octicons "mark-github" icon (MIT licence, GitHub, Inc.), drawn at 32 x 32 pixels.

Refer to [CLASSIC-MODE.md](CLASSIC-MODE.md), paragraph 9.

## 3. Music recordings

The 1995 game played its MIDI songs on the synthesizer that Windows had. In classic mode,
**Options > Sounds > Music Played On** selects the recording. The browser keeps this setting.

| Selection | Folder in `sounds/Retro/music/` | Source |
|---|---|---|
| Windows (Microsoft GS Wavetable), the default | `windows/` | The Windows `gm.dls` (a Roland GS sound set with a licence to Microsoft), recorded with FluidSynth 2.6.2. |
| Sound Blaster 16 (FM) | `soundblaster/` | The Yamaha OPL3 FM chip of the card (Nuked OPL3 emulation), with the Windows 9x FM instruments, through libADLMIDI (bank 58 and the "Win9x generic FM" volume model). |
| ESS AudioDrive (FM) | `ess/` | The ESS FM chip (ESFMu emulation), with the same Windows 9x FM instruments, in its OPL3-compatible mode. The ESS driver instruments for its native FM mode are not available. |
| Roland MT-32 | `mt32/` | The MT-32 emulation of Munt 2.7.1, with MT-32 ROMs (control ROM 2.07). Refer to paragraph 3.1. |
| Roland SC-88 | `sc88/` | A Roland SC-88 SoundFont (`Roland_SC-88.sf2`), recorded with FluidSynth 2.6.2. |
| GeneralUser GS | The music folder | The GeneralUser GS SoundFont. These are the first recordings. |

The MT-32 ROMs and the SC-88 SoundFont are copyrighted. They are not in the repository.

All the recordings have the same loudness (-16.6 LUFS). The fade at the end, after the last note,
is removed. Thus the songs loop without a pause.

### 3.1 MT-32 conversion

The MT-32 is older than General MIDI. Thus `tools/music/mt32convert.py` first does the setup that
an MT-32 owner did:

1. It sends the 8 busiest parts of the song to the 8 parts of the MT-32, on channels 2 to 9. It
   removes the other parts.
2. It changes each General MIDI instrument to the nearest MT-32 instrument.
3. It reverses the pan.
4. It scales the pitch bends to 2 semitones.

Some General MIDI drums are not on the MT-32. These drums make no sound.

### 3.2 Procedure: record a music set

1. Go to the repository root.
2. Run the command for the set:

   | Set type | Command |
   |---|---|
   | SoundFont or DLS | `tools/render-music.sh <set> <bank.sf2 or .dls>` |
   | Sound Blaster FM | `tools/render-music.sh soundblaster --fm` |
   | ESS FM | `tools/render-music.sh ess --fm` |
   | MT-32 | `tools/render-music.sh mt32 --mt32 <your MT-32 ROM folder>` |

3. The script records the songs. It adds the set to `sounds/Retro/music/sets.json`. The game
   reads this file. A set that is not in this file shows grey.

### 3.3 Procedure: build the FM and MT-32 players

The players for `--fm` and `--mt32` are small programs in `tools/music/`. They use these
libraries:

- libADLMIDI (<https://github.com/Wohlstand/libADLMIDI>),
- libmt32emu of Munt (<https://github.com/munt/munt>, tag `libmt32emu_2_7_1`).

Build them with gcc and g++. CMake is not necessary.

1. Build `adlrender` from the libADLMIDI folder:

   ```sh
   gcc -O2 -Iinclude -Isrc -c src/chips/nuked/nukedopl3.c src/chips/nuked/nukedopl2.c src/chips/nuked_fast/nukedopl3_fast.c src/chips/nuked_cqm/cqm.c src/chips/esfmu/esfm.c src/chips/esfmu/esfm_registers.c src/wopl/wopl_file.c src/models/*.c
   g++ -O2 -std=c++11 -DADLMIDI_DISABLE_DOSBOX_EMULATOR -DADLMIDI_DISABLE_JAVA_EMULATOR -DADLMIDI_DISABLE_MAME_OPL -DADLMIDI_DISABLE_OPAL_EMULATOR -DADLMIDI_DISABLE_YMFM_EMULATOR -Iinclude -Isrc -c src/adlmidi*.cpp src/inst_db.cpp src/chips/nuked_opl3.cpp src/chips/nuked_opl3_fast.cpp src/chips/nuked_opl2.cpp src/chips/nuked_cqm.cpp src/chips/esfmu_opl3.cpp <project>/tools/music/adlrender.cpp
   g++ -o adlrender *.o
   ```

2. Build `mt32render` from the `mt32emu/src` folder of Munt. First, copy
   `tools/music/mt32emu-config.h` to `config.h`:

   ```sh
   g++ -O2 -std=c++11 -I. -Isrchelper/srctools/include -c $(ls *.cpp | grep -v VersionTagging) sha1/*.cpp srchelper/InternalResampler.cpp srchelper/srctools/src/*.cpp <project>/tools/music/mt32render.cpp
   g++ -o mt32render *.o
   ```

## 4. Missing assets

The Wayback Machine did not keep these assets. We did not find them in other locations:

- the low-detail `*_QUARTER` textures. Only ARM devices (Surface RT) used them.
- some texture variants of Maze 2 and Maze 3 (for example, `MAZE2/WBASE_09` to `WBASE_12`,
  `MAZE2/FBASE_02`, and some glow maps and normal maps).
- the 2017 re-encodes of the "Modern" sounds. The game uses the 2014 recordings.
- `images/ui/hoverfb.png` (the Facebook share picture).
