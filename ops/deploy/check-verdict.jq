# #1457 THE VERDICT FOR A COMMIT'S SUITE CHECK, in one place, so the merge and the test read the same rule.
#
# A MISSING RESULT IS NEVER A PASS. `none` is its own answer, not an empty string that a `case` falls through, and it is what the
# API says when the workflow never ran for this commit - disabled, renamed, rate-limited, or the wrong sha. The gate that merged on
# 23 Dec did not read its poll result at all; this is the rule that stops the next one.
#
# Output: success | pending | none | failed:<status> <conclusion>
[.check_runs[]? | select(.name == "suite" and ((.app.slug // "") == "github-actions"))]
| if length == 0 then "none"
  elif any(.[]; .status == "completed" and .conclusion == "success") then "success"
  elif any(.[]; .status != "completed") then "pending"
  else "failed:" + (sort_by(.started_at // .completed_at // "") | reverse | .[0] | "\(.status) \(.conclusion)")
  end
