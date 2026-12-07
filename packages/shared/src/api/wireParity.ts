/**
 * Compile-time guard for a hand-written type that restates a generated Go wire
 * type (`./_generated`) with narrower unions or looser optionality: the two
 * must still name the same fields.
 *
 * A field added to, renamed on or dropped from the Go struct changes the
 * generated type, and the assertion then fails to compile with the field named
 * in the error. A field the client type declares that the Go struct does not
 * have must be listed as `ClientOnly`, which records that the server never
 * sends it.
 */
type Extra<A, B> = Exclude<keyof A, keyof B>;

export type SameFields<Hand, Wire, ClientOnly extends keyof Hand = never> = [
  Extra<Wire, Hand>,
  Exclude<Extra<Hand, Wire>, ClientOnly>,
] extends [never, never]
  ? true
  : {
      missingFromClientType: Extra<Wire, Hand>;
      notOnGoStruct: Exclude<Extra<Hand, Wire>, ClientOnly>;
    };

export type AssertWire<Checks extends readonly true[]> = Checks;

/**
 * For a client type that re-declares a wire array with a narrower element
 * type: the override drops the wire's nullability, so the wire field must not
 * be nullable. If the Go field stops being normalised to non-nil, the generated
 * type gains `| null` and this fails to compile.
 */
export type NeverNull<Field> = null extends Field ? { wireFieldMayBeNull: Field } : true;
