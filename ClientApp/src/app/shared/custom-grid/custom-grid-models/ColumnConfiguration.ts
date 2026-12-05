import { ColumnConfig } from "./ColumnConfig";
import { RendererParams } from "./RendererParams";

export interface ColumnConfiguration {

    columns?: ColumnConfig[];
    hasAction?: boolean,
    cellRendererParams?:  RendererParams[] ,
    headerRendererParams?:RendererParams[],
  
  
  
  
  
  }