package com.mee.qa

import android.view.View
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.NoMatchingViewException
import androidx.test.espresso.action.ViewActions.click
import androidx.test.espresso.action.ViewActions.closeSoftKeyboard
import androidx.test.espresso.action.ViewActions.replaceText
import androidx.test.espresso.assertion.ViewAssertions.matches
import androidx.test.espresso.matcher.ViewMatchers.isDisplayed
import androidx.test.espresso.matcher.ViewMatchers.withTagValue
import androidx.test.ext.junit.rules.ActivityScenarioRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.LargeTest
import org.hamcrest.Matcher
import org.hamcrest.Matchers.`is`
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters
// Expo prebuild puts MainActivity in the app's package (see app.json "android.package").
import com.emergent.fontlicensetool.k3igu9.MainActivity

/**
 * Espresso UI tests for MEE on Android. React Native sets each testID as the view's tag,
 * so views are found with withTagValue(is("<testID>")).
 * RN renders asynchronously, so every step polls until the view shows (up to [timeoutMs]).
 */
@RunWith(AndroidJUnit4::class)
@LargeTest
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class MeeUiTest {

  @get:Rule val activity = ActivityScenarioRule(MainActivity::class.java)

  private fun id(testId: String): Matcher<View> = withTagValue(`is`(testId))

  private fun waitFor(testId: String, timeoutMs: Long = 20_000) {
    val end = System.currentTimeMillis() + timeoutMs
    var last: Throwable? = null
    while (System.currentTimeMillis() < end) {
      try { onView(id(testId)).check(matches(isDisplayed())); return }
      catch (e: NoMatchingViewException) { last = e } catch (e: AssertionError) { last = e }
      Thread.sleep(250)
    }
    throw AssertionError("'$testId' did not appear within ${timeoutMs} ms", last)
  }

  private fun tap(testId: String) { waitFor(testId); onView(id(testId)).perform(click()) }

  private fun enterApp() { waitFor("start-screen", 30_000); tap("start-pill-start"); waitFor("nav-logo") }

  private fun openSection(name: String) {
    try { onView(id("tab-$name")).check(matches(isDisplayed())) } catch (e: Throwable) { tap("nav-logo") }
    tap("tab-$name")
  }

  @Test fun t01_startPageShowsAndOpensApp() { enterApp() }

  @Test fun t02_documentsSearchAndNew() {
    enterApp(); openSection("documents")
    waitFor("documents-search-input")
    onView(id("documents-search-input")).perform(replaceText("Meeting"), closeSoftKeyboard())
    tap("documents-search-clear")
    tap("documents-quick-new")
    waitFor("editor-scroll")
  }

  @Test fun t03_driveStartWritingOpensEditor() {
    enterApp(); openSection("drive")
    waitFor("home-templates-list")
    tap("home-go-fab")
    waitFor("editor-scroll")
  }

  @Test fun t04_fontsSearchAndFilter() {
    enterApp(); openSection("fonts")
    waitFor("fonts-list")
    onView(id("fonts-search-input")).perform(replaceText("Bitter"), closeSoftKeyboard())
    tap("fonts-search-clear")
    tap("fonts-filter-button"); waitFor("fonts-filter-sheet"); tap("fonts-filter-done")
  }

  @Test fun t05_environmentControls() {
    enterApp(); openSection("environment")
    waitFor("env-preview-stage")
    tap("env-spacing-plus"); tap("env-spacing-minus")
    tap("env-page-numbers-toggle"); tap("env-page-numbers-toggle")
  }

  @Test fun t06_settingsOpens() {
    enterApp(); openSection("settings")
    waitFor("setting-licenses")
  }
}
