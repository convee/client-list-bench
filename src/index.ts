export {
  dedupeList,
  splitLines,
  type DedupeOptions,
  type DedupeResult,
  type DuplicateEntry
} from "./dedupe.js";

export {
  compareLists,
  type CompareOptions,
  type CompareResult,
  type CompareStats
} from "./compare.js";

export {
  iterateCsvRfc4180,
  parseCsvRfc4180,
  parseCsvRfc4180 as parseCsv,
  compareCsvColumns,
  CsvParseError,
  type ParseCsvOptions,
  type CompareCsvColumnsOptions,
  type CompareCsvColumnsResult
} from "./csv-diff.js";

export {
  shuffleCsprng,
  splitRandomTeams,
  splitRandomTeams as splitIntoTeams,
  drawSecretSanta,
  SecretSantaConstraintError,
  type SplitTeamsOptions,
  type SplitTeamsByCountOptions,
  type SplitTeamsBySizeOptions,
  type SecretSantaOptions,
  type SecretSantaAssignment
} from "./randomizer.js";

export {
  cleanAndSortList,
  type CleanAndSortOptions,
  type CleanAndSortResult,
  type SortOrder
} from "./clean-sort.js";
