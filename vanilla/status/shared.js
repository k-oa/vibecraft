/** the names of status.json in the order of the file: the component `status` has one bit for each */
export const namesOf = table => Object.keys(table).filter(n => n[0] !== '_');
