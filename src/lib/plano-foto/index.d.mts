export type Point={x:number;y:number;size:number}
export function detectSeats(image:{width:number;height:number;data:ArrayLike<number>},options?:{contrast?:number;minSize?:number;maxSize?:number}):Point[]
export function groupRows(points:Point[],tolerance?:number):Point[][]
export function toggleSeat(points:Point[],x:number,y:number,diameter?:number):Point[]
