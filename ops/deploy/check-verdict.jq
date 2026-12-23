# #1457 THE VERDICT FOR A COMMIT'S SUITE CHECK, in one place, so the merge and the test read the same rule.
#
# A MISSING RESULT IS NEVER A PASS. `none` is its own answer, not an empty string that a `case` falls through, and it is what the
# API says when the workflow never ran for this commit - disabled, renamed, rate-limited, or the wrong sha. The gate that merged on
# 23 Dec did not read its poll result at all; this is the rule that stops the next one.
#
# THREE DIFFERENT ABSENCES, because they send a reader to three different places: `none` (the workflow did not run for this
# commit), `refused:<message>` (the API answered with an error - an expired token, a rate limit, a 404 - so the question was
# never asked), and `unreadable` (the body was not JSON at all, decided by the caller when jq fails). One word for all three
# would have the merge blocked for the right reason and the reader sent to the wrong place.
#
# Output: success | pending | none | refused:<message> | failed:<status> <conclusion>
if (.check_runs | type) != "array" then "refused:" + ((.message // "no check_runs in the response") | tostring)
else
[.check_runs[]? | select(.name == "suite" and ((.app.slug // "") == "github-actions"))]
| if length == 0 then "none"
  elif any(.[]; .status == "completed" and .conclusion == "success") then "success"
  elif any(.[]; .status != "completed") then "pending"
  else "failed:" + (sort_by(.started_at // .completed_at // "") | reverse | .[0] | "\(.status) \(.conclusion)")
  end
end
