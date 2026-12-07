/**
 * Course study kits: the `./toolkit`, `./flashcards`, `./glossary`, and
 * `./cheatsheet` exports of installed course packs, served lazily through
 * `host.courseStudy`. The toolkit types mirror the pack authoring schema in
 * `@linear-pad/plugin-sdk/course-toolkit`.
 */

export interface CourseStudyDecisionOption {
  readonly label: string;
  readonly nextId?: string;
  readonly result?: {
    readonly title: string;
    readonly recommendation: string;
    readonly complexity?: string;
    readonly snippet?: string;
    readonly itemIds?: readonly string[];
  };
}

export interface CourseStudyDecisionNode {
  readonly prompt: string;
  readonly context?: string;
  readonly options: readonly CourseStudyDecisionOption[];
}

export interface CourseStudyDecisionTree {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly rootId: string;
  readonly nodes: Readonly<Record<string, CourseStudyDecisionNode>>;
}

export type CourseStudyCalculatorPreset =
  | 'complexity-budget'
  | 'ds-operations'
  | 'system-capacity'
  | 'sla-availability'
  | 'go-slice-growth'
  | 'java-memory-layout'
  | 'math-calculus-plotter'
  | 'python-container-cost';

export interface CourseStudyCalculatorInput {
  readonly id: string;
  readonly label: string;
  readonly kind: 'range' | 'number' | 'select';
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly defaultValue: number | string;
  readonly unit?: string;
  readonly options?: readonly { readonly value: string; readonly label: string }[];
}

export interface CourseStudyCalculator {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly preset: CourseStudyCalculatorPreset;
  readonly inputs: readonly CourseStudyCalculatorInput[];
  readonly notes?: readonly string[];
}

export interface CourseStudyComparisonRow {
  readonly name: string;
  readonly category: string;
  readonly badges?: readonly string[];
  readonly values: readonly string[];
  readonly takeaway: string;
  readonly itemId?: string;
}

export interface CourseStudyComparisonMatrix {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly columns: readonly string[];
  readonly rows: readonly CourseStudyComparisonRow[];
}

export interface CourseStudyIdiomPair {
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly beforeCode: string;
  readonly afterCode: string;
  readonly whyItMatters: string;
  readonly metric?: string;
  readonly itemId?: string;
}

export interface CourseStudyIdiomTranslator {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly beforeLabel: string;
  readonly afterLabel: string;
  readonly pairs: readonly CourseStudyIdiomPair[];
}

export interface CourseStudyMemoryStep {
  readonly label: string;
  readonly explanation: string;
  readonly stack: readonly {
    readonly name: string;
    readonly value: string;
    readonly targetId?: string;
  }[];
  readonly heap: readonly {
    readonly id: string;
    readonly kind: string;
    readonly header?: string;
    readonly fields: readonly {
      readonly label: string;
      readonly value: string;
      readonly highlight?: boolean;
    }[];
  }[];
  readonly output?: string;
}

export interface CourseStudyMemoryScenario {
  readonly id: string;
  readonly title: string;
  readonly code: string;
  readonly steps: readonly CourseStudyMemoryStep[];
}

export interface CourseStudyMemoryInspector {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly scenarios: readonly CourseStudyMemoryScenario[];
}

export interface CourseStudyRefactorDrill {
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly buggyCode: string;
  readonly symptom: string;
  readonly prompt: string;
  readonly choices: readonly {
    readonly label: string;
    readonly correct?: boolean;
    readonly fixedCode?: string;
    readonly feedback: string;
  }[];
}

export interface CourseStudyRefactorClinic {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly drills: readonly CourseStudyRefactorDrill[];
}

export interface CourseStudyReferenceCard {
  readonly id: string;
  readonly category: string;
  readonly title: string;
  readonly signature?: string;
  readonly complexity?: string;
  readonly snippet?: string;
  readonly rules: readonly string[];
  readonly gotcha?: string;
  readonly itemId?: string;
}

export interface CourseStudyReferenceDeck {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly cards: readonly CourseStudyReferenceCard[];
}

export interface CourseStudyRealWorldScenario {
  readonly id: string;
  readonly title: string;
  readonly system: string;
  readonly domain: string;
  readonly problem: string;
  readonly courseConcept: string;
  readonly architectureMove: string;
  readonly metrics: readonly string[];
  readonly itemIds?: readonly string[];
}

/** A pack's `./toolkit` export (schema 1). */
export interface CourseStudyToolkit {
  readonly schema: 1;
  readonly courseId: string;
  readonly title: string;
  readonly subtitle: string;
  readonly decisionTree: CourseStudyDecisionTree;
  readonly calculators: readonly CourseStudyCalculator[];
  readonly comparisonMatrices: readonly CourseStudyComparisonMatrix[];
  readonly idiomTranslators: readonly CourseStudyIdiomTranslator[];
  readonly memoryInspectors: readonly CourseStudyMemoryInspector[];
  readonly refactorClinics: readonly CourseStudyRefactorClinic[];
  readonly referenceDecks: readonly CourseStudyReferenceDeck[];
  readonly realWorldScenarios: readonly CourseStudyRealWorldScenario[];
}

/** One card of a pack's `./flashcards` export. */
export interface CourseStudyFlashcard {
  readonly id: string;
  readonly category: string;
  readonly topicId: string;
  readonly topicTitle: string;
  readonly front: string;
  readonly back: string;
  readonly hint?: string;
}

/** One term of a pack's `./glossary` export; `lessonId` is a catalog item id. */
export interface CourseStudyGlossaryTerm {
  readonly id: string;
  readonly term: string;
  readonly summary: string;
  readonly examples: readonly string[];
  readonly lessonId: string;
  readonly lessonTitle: string;
  readonly topicId: string;
  readonly topicTitle: string;
}

export interface CourseStudyCheatsheetSection {
  readonly topicId: string;
  readonly topicTitle: string;
  readonly summary: string;
  readonly definitions: readonly CourseStudyGlossaryTerm[];
  readonly rules: readonly { readonly text: string; readonly lessonTitle: string }[];
}

/** A pack's `./cheatsheet` export. */
export interface CourseStudyCheatsheet {
  readonly courseId: string;
  readonly courseTitle: string;
  readonly sections: readonly CourseStudyCheatsheetSection[];
  readonly referenceDecks: readonly CourseStudyReferenceDeck[];
}

/** The parts of a study kit, each loaded on its own. */
export interface CourseStudyParts {
  readonly toolkit: CourseStudyToolkit;
  readonly flashcards: readonly CourseStudyFlashcard[];
  readonly glossary: readonly CourseStudyGlossaryTerm[];
  readonly cheatsheet: CourseStudyCheatsheet;
}

export type CourseStudyPart = keyof CourseStudyParts;

/** An installed course pack that ships a study kit, listed without loading it. */
export interface CourseStudyKitInfo {
  /** The course id the pack's toolkit and cheatsheet share, e.g. `golang-tiny`. */
  readonly id: string;
  readonly title: string;
  /** The npm package the kit comes from. */
  readonly packageName: string;
  /** In-app path of the course map. */
  readonly path: string;
  /**
   * Browse category ids of the course's topics. `PlatformContext.courseId` is
   * usually one of these (the open category) rather than the course id.
   */
  readonly categoryIds?: readonly string[];
  /** The editor language a language course teaches (e.g. `go`), to match `PlatformContext.language`. */
  readonly language?: string;
}

/** One card of the Tech Encyclopedia flashcard deck. */
export interface CourseStudyEncyclopediaCard {
  readonly id: string;
  readonly entryId: string;
  readonly entryName: string;
  readonly categoryId: string;
  readonly cardType: string;
  readonly front: string;
  readonly back: string;
  readonly tags: readonly string[];
  /** In-app path of the card's Tech Encyclopedia entry. */
  readonly path: string;
}

/** A Tech Encyclopedia entry's names, for linking terms to it. */
export interface CourseStudyEncyclopediaEntry {
  readonly id: string;
  readonly name: string;
  readonly aliases: readonly string[];
  /** In-app path of the entry's Tech Encyclopedia page. */
  readonly path: string;
}

/** Study content from installed course packs and the Tech Encyclopedia. */
export interface CourseStudyApi {
  /** Installed study kits. */
  readonly kits: readonly CourseStudyKitInfo[];
  /** Loads one part of a kit on first use; rejects for a kit that is not installed. */
  load<P extends CourseStudyPart>(kitId: string, part: P): Promise<CourseStudyParts[P]>;
  /** Loads the Tech Encyclopedia flashcard deck. */
  loadEncyclopediaDeck(): Promise<readonly CourseStudyEncyclopediaCard[]>;
  /** Loads the Tech Encyclopedia entries' names and aliases. */
  loadEncyclopediaEntries(): Promise<readonly CourseStudyEncyclopediaEntry[]>;
  /** In-app path that opens a lesson or problem by its catalog item id. */
  itemPath(itemId: string): string;
}
