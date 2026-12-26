import { parseCoordinates } from "specimen-coordinate-parser";
for (const input of ["北緯35度30分 東経139度45分","35.5, 45.0","-35N 139E"]) {
  console.log(JSON.stringify(parseCoordinates(input)));
}
