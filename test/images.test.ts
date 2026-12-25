import { expect, test } from "bun:test";
import { imageMarkdown, pictureName, webPictureIn } from "../src/images";

const now = new Date(2026, 11, 3, 9, 5, 7);

test("a pasted screenshot is named after the time", () => {
  expect(pictureName(new File([], "image.png", { type: "image/png" }), now)).toBe(
    "pasted-2026-12-03-090507.png",
  );
  expect(pictureName(new File([], "Cat.jpeg", { type: "image/jpeg" }), now)).toBe("Cat.jpeg");
  expect(pictureName(new File([], "logo", { type: "image/svg+xml" }), now)).toBe("logo.svg");
});

test("a link to a picture survives spaces and brackets in its name", () => {
  expect(imageMarkdown("assets/My cat (1).png")).toBe(
    "![My cat (1)](assets/My%20cat%20%281%29.png)",
  );
  expect(imageMarkdown("assets/pasted-2026-12-03-090507.png")).toBe(
    "![](assets/pasted-2026-12-03-090507.png)",
  );
});

test("a picture dragged out of a web page is linked where it is", () => {
  const drag = (html: string) =>
    webPictureIn({ getData: (type: string) => (type === "text/html" ? html : "") } as DataTransfer);
  const address = "https://example.com/a%20b.png?w=2#top";
  expect(drag(`<a href="/x"><img src="${address}" alt="A"></a>`)).toBe(address);
  expect(drag(`<p>Words <img src="${address}"></p>`)).toBeNull();
  expect(drag('<img src="file:///etc/a.png">')).toBeNull();
  expect(drag("")).toBeNull();
  expect(imageMarkdown(address)).toBe(`![a%20b](${address})`);
});
