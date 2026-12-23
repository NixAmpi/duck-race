export type PaletteId =
  | 'sunny' | 'coral' | 'mint' | 'sky' | 'bubblegum' | 'lavender'
  | 'lime' | 'snow' | 'tangerine' | 'midnight' | 'cherry' | 'teal';

export type AccessoryId =
  | 'none' | 'cap' | 'bow' | 'shades' | 'crown' | 'flower'
  | 'headphones' | 'party' | 'beanie' | 'tophat'
  // Themed headwear
  | 'pirate' | 'wizard' | 'cowboy' | 'ninja' | 'racer' | 'detective' | 'viking' | 'astronaut';

export type PatternId = 'plain' | 'spots' | 'stripes' | 'belly' | 'stars' | 'split';

export type EnvironmentId = 'lagoon' | 'sunset' | 'moonlit';

export interface DuckLook {
  palette: PaletteId;
  accessory: AccessoryId;
  /** Body marking. Saved data from before patterns existed reads as 'plain'. */
  pattern: PatternId;
}

export interface Participant {
  id: string;
  name: string;
  look: DuckLook;
}

export type QualityId = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
/** Camera framing only: it never touches the race itself. */
export type CameraId = 'cinematic' | 'leader' | 'wide' | 'steady';
export type LabelsId = 'auto' | 'leaders' | 'off';
export type MotionId = 'system' | 'reduce' | 'full';

export interface RaceSettings {
  /** Target winning time in seconds (5–60). */
  duration: number;
  removeWinner: boolean;
  sfx: boolean;
  music: boolean;
  /** Master volume, 0–1. */
  volume: number;
  /** Music level under the master volume, 0–1. */
  musicVolume: number;
  /** Sound effects level under the master volume, 0–1. */
  sfxVolume: number;
  environment: EnvironmentId;
  quality: QualityId;
  camera: CameraId;
  labels: LabelsId;
  /** Short race announcements: lead changes, final stretch, photo finish. */
  announcer: boolean;
  motion: MotionId;
}

/** Facts measured during the race, shown on the results screen. */
export interface RaceStats {
  /** Lead changes after the start. */
  leadChanges: number;
  /** Gap between first and second at the line, in seconds; null if second did not finish. */
  margin: number | null;
  photoFinish: boolean;
}

export interface Placement {
  id: string;
  name: string;
  look: DuckLook;
  place: number;
  /** Finish time in seconds, or null if ranked by distance at the cutoff. */
  time: number | null;
}

export interface RaceRecord {
  id: string;
  /** Epoch milliseconds. */
  at: number;
  ducks: number;
  duration: number;
  podium: Placement[];
}
