# Founder numbers reissued in real-join order (12 Dec 2026)

Founder numbers were first issued by join order across every account, and 195 of the first 596 sat on marked test
accounts. A real player told "Founder #412 (first 1000 explorers)" was therefore the 412th account, not the 412th person.

The numbers were reissued on 12 Dec 2026 in order of `joined_at` among accounts with `test_marker IS NULL` only.
Marked accounts hold no founder number at all. Two rules applied on the owner's instruction:

1. If an old unmarked account cannot be told apart from a person, it keeps its place in unmarked order - that is closer to
   the truth than counting rigs, and there is no field that separates the two.
2. The owner's own account, which joined on the first day, keeps number 1.

The audit record - every account, its old number, its new number, and its marker - is kept privately with the owner and is
not in this repository: it is a list of real people, and a public repository is not the place for it.
It is also the rollback: restoring `old_founder_no` for every row puts the previous numbering back exactly.

No announcement was made to players. The badge number changed and nothing else.
