Last week we refunded twice as often as the week before. I am sure of the
numbers, less sure of the cause: every double refund I opened had two clicks on
the retry button.

| Week | Orders | Refunds | Rate |
| ---- | -----: | ------: | ---: |
| 48   |   4120 |      82 | 2.0% |
| 49   |   3980 |     163 | 4.1% |

The rate is $r = f/n$, refunds divided by orders. For last week:

$$ r = \frac{163}{3980} \approx 0.041 $$

To count your own shop:

```sql
SELECT count(*) FROM refunds WHERE created_at >= '2026-11-30';
```

Dead end: the bank's export has no order numbers, so it cannot show this.
@kestrel, can you switch the button off until it is fixed?
