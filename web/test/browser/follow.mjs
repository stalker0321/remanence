// A route's link, the way the current shell offers it. There is no menu: Home
// has the two cards and the header icons, and every other screen has a way
// back. So take the link that is shown, going home first when there is none.
export async function goHome(page) {
  // The way out of a flow is the last of its links home: Create's arrow walks its steps first.
  await page.locator('[data-testid=flow-close],[data-testid=flow-back],[data-testid=scan-back]').last().click()
}

export async function follow(page, path) {
  await page.locator('.home-bar,.flow-bar,.scan-top').first().waitFor()
  const link = page.locator(`a[href="${path}"]:visible`).first()
  if (await link.count() === 0) await goHome(page)
  await link.click()
}
