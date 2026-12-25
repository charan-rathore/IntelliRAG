use pulldown_cmark::{CodeBlockKind, Event, LinkType, Options, Parser, Tag, TagEnd};
use std::ops::Range;

/// Where in the answer a piece was written.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Context {
    /// `like this`
    Code,
    /// A line of a shell block.
    Shell,
    /// The target of a relative link.
    Link,
    /// A quoted paragraph.
    Quote,
}

/// A stretch of the answer a rule may recognise.
#[derive(Debug, Clone)]
pub struct Piece {
    pub text: String,
    pub context: Context,
    pub range: Range<usize>,
    pub line: usize,
    /// The same sentence up to the piece; for a quoted paragraph, the sentence that introduces it.
    pub before: String,
}

impl Piece {
    /// The sentence proposes something rather than describing what's there: "create `src/new.ts`".
    pub fn is_proposal(&self) -> bool {
        const WORDS: [&str; 22] = [
            "create",
            "creating",
            "add",
            "adding",
            "new",
            "rename",
            "call it",
            "name it",
            "named",
            "for example",
            "e.g",
            "such as",
            "like",
            "say",
            "imagine",
            "suppose",
            "your",
            "generate",
            "generates",
            "write",
            "save",
            "would",
        ];
        let said = self.before.to_lowercase();
        let near = said
            .char_indices()
            .rev()
            .nth(70)
            .map_or(&said[..], |(i, _)| &said[i..]);
        WORDS.iter().any(|w| {
            near.match_indices(w).any(|(i, _)| {
                let edge = |c: Option<char>| c.is_none_or(|c| !c.is_alphanumeric());
                edge(near[..i].chars().next_back()) && edge(near[i + w.len()..].chars().next())
            })
        })
    }
}

/// Splits an answer into the pieces worth reading. Ordinary prose is left alone:
/// a word is only a claim about code when the writer set it as code.
pub fn pieces(answer: &str) -> Vec<Piece> {
    let starts: Vec<usize> = std::iter::once(0)
        .chain(answer.match_indices('\n').map(|(i, _)| i + 1))
        .collect();
    let line = |at: usize| starts.partition_point(|&s| s <= at);
    let (mut out, mut said, mut introduced) = (Vec::new(), String::new(), String::new());
    let (mut shell, mut fence): (bool, bool) = (false, false);
    let mut quote: Option<(usize, String)> = None;
    for (event, range) in Parser::new_ext(answer, Options::ENABLE_TABLES).into_offset_iter() {
        match event {
            Event::Start(Tag::CodeBlock(kind)) => {
                fence = true;
                let lang = match &kind {
                    CodeBlockKind::Fenced(l) => {
                        l.split([' ', ',', '{']).next().unwrap_or("").to_lowercase()
                    }
                    CodeBlockKind::Indented => String::new(),
                };
                shell = ["sh", "bash", "shell", "console", "zsh", "shell-session"]
                    .contains(&lang.as_str());
            }
            Event::End(TagEnd::CodeBlock) => (fence, shell) = (false, false),
            Event::Text(t) if fence => {
                if shell {
                    let mut at = range.start;
                    for l in t.split_inclusive('\n') {
                        let trimmed = l.trim();
                        let command = trimmed.strip_prefix("$ ").unwrap_or(trimmed);
                        if !command.is_empty() && !command.starts_with('#') {
                            let from = at + l.find(command).unwrap_or(0);
                            out.push(Piece {
                                text: command.to_string(),
                                context: Context::Shell,
                                range: from..from + command.len(),
                                line: line(from),
                                before: String::new(),
                            });
                        }
                        at += l.len();
                    }
                }
            }
            Event::Start(Tag::BlockQuote(_)) => {
                introduced = std::mem::take(&mut said);
                quote = Some((range.start, String::new()));
            }
            Event::End(TagEnd::BlockQuote(_)) => {
                if let Some((from, text)) = quote.take() {
                    let text = text.trim().to_string();
                    out.push(Piece {
                        text,
                        context: Context::Quote,
                        range: from..range.end,
                        line: line(from),
                        before: std::mem::take(&mut introduced),
                    });
                }
            }
            Event::Code(t) => {
                if let Some((_, q)) = &mut quote {
                    q.push_str(&t);
                }
                // Inside the backticks, however many there are.
                let raw = &answer[range.clone()];
                let from = range.start + raw.find(&*t).unwrap_or(0);
                out.push(Piece {
                    text: t.to_string(),
                    context: Context::Code,
                    range: from..(from + t.len()).min(range.end),
                    line: line(from),
                    before: said.clone(),
                });
                said.push_str(&t);
            }
            Event::Text(t) => {
                if let Some((_, q)) = &mut quote {
                    q.push_str(&t);
                }
                said.push_str(&t);
                if let Some(i) = said.rfind(". ") {
                    said.drain(..i + 2);
                }
            }
            Event::SoftBreak | Event::HardBreak => {
                if let Some((_, q)) = &mut quote {
                    q.push(' ');
                }
                said.push(' ');
            }
            Event::Start(
                Tag::Link {
                    link_type,
                    dest_url,
                    ..
                }
                | Tag::Image {
                    link_type,
                    dest_url,
                    ..
                },
            ) if link_type != LinkType::Email
                && !dest_url.contains(':')
                && !dest_url.starts_with(['#', '/'])
                && !dest_url.is_empty() =>
            {
                out.push(Piece {
                    text: dest_url.to_string(),
                    context: Context::Link,
                    range: range.clone(),
                    line: line(range.start),
                    before: String::new(),
                })
            }
            Event::Start(Tag::Paragraph | Tag::Item | Tag::Heading { .. } | Tag::TableCell) => {
                said.clear()
            }
            _ => {}
        }
    }
    out
}
