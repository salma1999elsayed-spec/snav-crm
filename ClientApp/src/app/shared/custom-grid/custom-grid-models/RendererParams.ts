import { cellOperations } from "./CellOperations";

export interface RendererParams{
  icon?: string,
  cellOperations?: cellOperations,
  class?:string;
  label?:string;
  }