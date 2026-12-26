export type Span = {start:number;end:number;raw:string};
export type Hit<T> = Span & {status:"parsed"|"review";value:T|null;alternatives:T[];warnings:string[]};
export type Result<T> = {hits:Hit<T>[]};
export type Coordinate = {latitude:number;longitude:number;format:"dd"|"dm"|"dms"};
export type CoordinateValue = Coordinate;
export type CoordinateOptions = {order?:"auto"|"latlon"|"lonlat"};
export declare function parseCoordinates(text:string, options?:CoordinateOptions):Result<Coordinate>;
