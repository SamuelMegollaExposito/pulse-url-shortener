/**
 * Produces short codes for links that have no custom slug.
 */
export interface CodeGenerator {
  /**
   * @returns A fresh, unpredictable Base62 code.
   */
  generate(): Promise<string>;
}
