export const authors = Array.from({ length: 6 }, (_, index) => ({
  name: `Author ${index + 1}`,
  email: `author${index + 1}@example.com`,
}))

const postDetails = [
  ['draft', '2021-08-19T02:30:00.000Z', 0],
  ['published', '2021-04-22T05:43:51.000Z', 1],
  ['draft', '2021-02-02T20:02:37.000Z', 2],
  ['published', '2021-05-07T22:17:07.000Z', 2],
  ['draft', '2021-03-09T05:41:37.000Z', 3],
  ['published', '2021-07-27T00:12:02.000Z', 3],
  ['draft', '2021-08-07T05:50:57.000Z', 4],
  ['published', '2021-03-01T06:41:57.000Z', 5],
] as const

export const posts = postDetails.map(([status, publishDate, authorIndex], index) => ({
  title: `Example post ${index + 1}`,
  status,
  publishDate,
  author: authors[authorIndex].name,
  content: `This is sample content for example post ${index + 1}.`,
}))
