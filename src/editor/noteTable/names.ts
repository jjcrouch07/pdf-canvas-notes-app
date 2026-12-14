/** Node names of the note table. Call sites check these instead of spelling the names out. */
export const TABLE_NAME = "noteTable";
export const ROW_NAME = "noteRow";
export const CELL_NAME = "noteCell";

export const isTableCell = (name: string): boolean => name === CELL_NAME;
export const isTableNode = (name: string): boolean => name === TABLE_NAME || name === ROW_NAME || name === CELL_NAME;
