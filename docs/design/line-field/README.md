# One white sheet, one pattern, one yellow line

The landing had three problems. The Ask button was louder than the box it belonged to. The demo wiped its own answer while typing the next question, so 18% to 19% of the time a visitor saw an empty panel. And yellow filled whole sections, so it no longer meant anything.

**Rules now**

1. The place to type is the brightest thing on the page: a white sheet on black. The button is quiet.
2. Yellow marks evidence: the line that answers, and passages that were kept. Tabs, buttons, cards and charts are black and white.
3. One pattern everywhere. Each dash behind the hero is a word of the README being searched, drawn from the file itself. It changes when you change repo, and the answering line lights up in it. A still strip of the same dashes separates chapters and fills the score bars.
4. A demo that loops never empties its own stage. The last answer stays, dimmed, until the next one is ready.
5. Official marks where a product is named: GitHub's own logo and issue icon.
6. Dark for everyone. The light theme is gone.

**What we looked at**: context.dev and Exa (one world behind, one bright box in front), v0 and Lovable (small, flat send buttons), turbopuffer and Greptile (one strong idea, few words). None of their patterns or colours are used.

## One file behind the whole page (23 December)

The pattern used to stop after the first screen and come back at the end, with a still strip between sections. The page looked like a decorated box on top of a lot of black.

Now it is one canvas behind everything:

- Scrolling reads on through the same file.
- The page measures its own words and cards into a map of 16px cells, and the lines part around them. Nothing is placed by hand, so it holds at any width and when a section opens.
- Lines under the pointer light up, and fast scrolling brightens the file a little.
- Yellow still means one thing, the line that answers.

At 1440 px and 2x it uses about 11 ms of script a second. With reduced motion it only redraws when you scroll.
