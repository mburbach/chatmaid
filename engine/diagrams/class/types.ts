// ============================================================================
// Class diagram types
//
// Models the parsed and positioned representations of a Mermaid class diagram.
// Class diagrams show UML class relationships, inheritance, composition, etc.
// ============================================================================

/** Parsed class diagram — logical structure from mermaid text */
export interface ClassDiagram {
  /** All class definitions */
  classes: ClassNode[]
  /** Relationships between classes */
  relationships: ClassRelationship[]
  /** Optional namespace groupings */
  namespaces: ClassNamespace[]
}

export interface ClassNode {
  id: string
  label: string
  /** Annotation like <<interface>>, <<abstract>>, <<service>>, <<enumeration>> */
  annotation?: string
  /** Class attributes (fields/properties) */
  attributes: ClassMember[]
  /** Class methods (functions) */
  methods: ClassMember[]
}

export interface ClassMember {
  /** Visibility: + public, - private, # protected, ~ package */
  visibility: '+' | '-' | '#' | '~' | ''
  /** Member name */
  name: string
  /** Type annotation (e.g., "String", "int", "void") */
  type?: string
  /** Whether the member is static (underlined in UML) */
  isStatic?: boolean
  /** Whether the member is abstract (italic in UML) */
  isAbstract?: boolean
  /** Whether the member is a method (renders with parentheses) */
  isMethod?: boolean
  /** Method parameters (e.g., "data", "key, val") — only for methods */
  params?: string
}

/** Relationship types following UML conventions */
export type RelationshipType =
  | 'inheritance'   // A <|-- B   (solid line, hollow triangle)
  | 'composition'   // A *-- B    (solid line, filled diamond)
  | 'aggregation'   // A o-- B    (solid line, hollow diamond)
  | 'association'   // A --> B    (solid line, open arrow)
  | 'dependency'    // A ..> B    (dashed line, open arrow)
  | 'realization'   // A ..|> B   (dashed line, hollow triangle)

export interface ClassRelationship {
  from: string
  to: string
  type: RelationshipType
  /**
   * Which end of the relationship line has the UML marker (triangle, diamond, arrow).
   * Determined by the arrow syntax direction:
   *   - Prefix markers like `<|--`, `*--`, `o--` → 'from' (marker on left/from side)
   *   - Suffix markers like `..|>`, `-->`, `..>`, `--*`, `--o` → 'to' (marker on right/to side)
   * Before layout, inheritance and realization lines with their only marker at 'from' are
   * turned round to 'to' (write-toward-marker.ts), so `A <|-- B` reaches layout as `B --|> A`.
   */
  markerAt: 'from' | 'to'
  /**
   * Type of the marker at the opposite end, for lines with a marker on both ends
   * (`A <|--|> B`). Then `markerAt` is 'from' and `type` is the type at the from end.
   */
  farType?: RelationshipType
  /** Whether the line is dashed (`..`) */
  dashed: boolean
  /** Label on the relationship line */
  label?: string
  /** Cardinality at the "from" end (e.g., "1", "*", "0..1") */
  fromCardinality?: string
  /** Cardinality at the "to" end */
  toCardinality?: string
}

export interface ClassNamespace {
  name: string
  classIds: string[]
}
