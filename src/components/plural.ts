export const plural = (count: number, word: string, many = `${word}s`) => `${count} ${count === 1 ? word : many}`
