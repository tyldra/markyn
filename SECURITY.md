# Security policy

Security fixes go into the newest version only.

## Reporting a vulnerability

Do not use public issues. Report privately through
[GitHub private vulnerability reporting](https://github.com/tyldra/markyn/security/advisories/new),
or email yogeshprasad098@gmail.com.

Include the version or commit, your system, what an attacker gains, and a file or steps that show
it. Expect a reply within 7 days and an assessment within 14. This is a volunteer project; these are
targets, not guarantees. Please allow up to 90 days for a fix before publishing.

## What Markyn protects against

A Markdown file is untrusted. It must not be able to:

- run code: its HTML is cleaned with DOMPurify, and the content security policy blocks scripts;
- read other files: it can load only images, video and audio, also in the Mac's Quick Look preview;
- start programs: a link to anything but a web page, mail address or Markdown file only shows that
  file in its folder.

It can load images from the web, which tells their server that you opened it. Set
`"remoteImages": false` to stop that.

Themes and styles are trusted, as you put them in your own folder, but they are CSS only: Markyn runs
no code from that folder.
