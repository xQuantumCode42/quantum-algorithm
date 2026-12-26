export const pythonTemplates = {
  "dsu": `
class DSU:
    def __init__(self, n):
        self.parent = list(range(n))
        self.size = [1] * n

    def find(self, x):
        while x != self.parent[x]:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def unite(self, a, b):
        a, b = self.find(a), self.find(b)
        if a == b:
            return False
        if self.size[a] < self.size[b]:
            a, b = b, a
        self.parent[b] = a
        self.size[a] += self.size[b]
        return True
`,

  "bit": `
class Fenwick:
    def __init__(self, n):
        self.tree = [0] * (n + 1)

    def add(self, i, value):
        if not 0 <= i < len(self.tree) - 1:
            raise IndexError(i)
        i += 1
        while i < len(self.tree):
            self.tree[i] += value
            i += i & -i

    def prefix(self, r):
        total = 0
        while r:
            total += self.tree[r]
            r -= r & -r
        return total

    def range(self, l, r):
        return self.prefix(r) - self.prefix(l)
`,

  "segment": `
class SegmentTree:
    def __init__(self, n):
        self.n = n
        self.tree = [0] * (2 * n)

    def set(self, i, value):
        i += self.n
        self.tree[i] = value
        while i > 1:
            i //= 2
            self.tree[i] = self.tree[2*i] + self.tree[2*i + 1]

    def sum(self, l, r):
        l, r = l + self.n, r + self.n
        total = 0
        while l < r:
            if l & 1:
                total += self.tree[l]
                l += 1
            if r & 1:
                r -= 1
                total += self.tree[r]
            l //= 2
            r //= 2
        return total
`,

  "trie": `
class Trie:
    def __init__(self):
        self.root = {}

    def insert(self, word):
        node = self.root
        for ch in word:
            node = node.setdefault(ch, {})
        node[None] = True

    def contains(self, word, prefix=False):
        node = self.root
        for ch in word:
            if ch not in node:
                return False
            node = node[ch]
        return prefix or None in node
`,

  "xor-trie": `
class XorTrie:
    def __init__(self):
        self.root = {}

    def insert(self, x):
        node = self.root
        for i in reversed(range(32)):
            node = node.setdefault((x >> i) & 1, {})

    def max_xor(self, x):
        if not self.root:
            raise ValueError("insert a number first")
        node, result = self.root, 0
        for i in reversed(range(32)):
            bit = (x >> i) & 1
            if 1 - bit in node:
                result |= 1 << i
                bit ^= 1
            node = node[bit]
        return result
`,

  "sieve": `
from math import isqrt

def sieve(n):
    prime = [True] * (n + 1)
    prime[0] = False
    if n >= 1:
        prime[1] = False
    for p in range(2, isqrt(n) + 1):
        if prime[p]:
            for x in range(p * p, n + 1, p):
                prime[x] = False
    return prime
`,

  "treap": `
from random import getrandbits

class Treap:
    class Node:
        def __init__(self, key):
            self.key = key
            self.priority = getrandbits(64)
            self.left = self.right = None

    def __init__(self):
        self.root = None

    def split(self, p, key):
        if not p:
            return None, None
        if p.key < key:
            p.right, right = self.split(p.right, key)
            return p, right
        left, p.left = self.split(p.left, key)
        return left, p

    def merge(self, a, b):
        if not a or not b:
            return a or b
        if a.priority > b.priority:
            a.right = self.merge(a.right, b)
            return a
        b.left = self.merge(a, b.left)
        return b

    def contains(self, key):
        p = self.root
        while p and p.key != key:
            p = p.left if key < p.key else p.right
        return p is not None

    def insert(self, key):
        if not self.contains(key):
            a, b = self.split(self.root, key)
            self.root = self.merge(self.merge(a, self.Node(key)), b)
`,

  "dijkstra": `
from heapq import heappop, heappush
from math import inf

# graph[u] 由 (終點, 非負邊權) 組成
def dijkstra(graph, source):
    dist = [inf] * len(graph)
    dist[source] = 0
    heap = [(0, source)]
    while heap:
        d, u = heappop(heap)
        if d != dist[u]:
            continue
        for v, weight in graph[u]:
            if d + weight < dist[v]:
                dist[v] = d + weight
                heappush(heap, (dist[v], v))
    return dist
`,

  "kmp": `
def kmp(text, pattern):
    if not pattern:
        return []
    pi = [0] * len(pattern)
    j = 0
    for i in range(1, len(pattern)):
        while j and pattern[i] != pattern[j]:
            j = pi[j - 1]
        if pattern[i] == pattern[j]:
            j += 1
        pi[i] = j
    hits = []
    j = 0
    for i, ch in enumerate(text):
        while j and ch != pattern[j]:
            j = pi[j - 1]
        if ch == pattern[j]:
            j += 1
        if j == len(pattern):
            hits.append(i - j + 1)
            j = pi[j - 1]
    return hits
`,

  "modpow": `
def mod_pow(base, exponent, mod):
    if exponent < 0 or mod <= 0:
        raise ValueError("require exponent >= 0 and mod > 0")
    result = 1 % mod
    base %= mod
    while exponent:
        if exponent & 1:
            result = result * base % mod
        base = base * base % mod
        exponent >>= 1
    return result
`,

  "bfs": `
from collections import deque

def bfs(graph, source):
    dist = [-1] * len(graph)
    dist[source] = 0
    q = deque([source])
    while q:
        u = q.popleft()
        for v in graph[u]:
            if dist[v] == -1:
                dist[v] = dist[u] + 1
                q.append(v)
    return dist
`,

  "topo": `
from collections import deque

def topo(graph):
    indegree = [0] * len(graph)
    for row in graph:
        for v in row:
            indegree[v] += 1
    q = deque(i for i, d in enumerate(indegree) if d == 0)
    order = []
    while q:
        u = q.popleft()
        order.append(u)
        for v in graph[u]:
            indegree[v] -= 1
            if indegree[v] == 0:
                q.append(v)
    return order  # 長度小於節點數時有環
`,

  "floyd": `
from math import inf

def floyd(d, unreachable=inf):
    n = len(d)
    for k in range(n):
        for i in range(n):
            if d[i][k] == unreachable:
                continue
            for j in range(n):
                if d[k][j] != unreachable:
                    d[i][j] = min(d[i][j], d[i][k] + d[k][j])
    return d
`,

  "gcd": `
def gcd(a, b):
    while b:
        a, b = b, a % b
    return abs(a)
`,

  "spf": `
def smallest_factor(n):
    spf = [0] * (n + 1)
    for p in range(2, n + 1):
        if spf[p] == 0:
            spf[p] = p
            for x in range(p * p, n + 1, p):
                if not spf[x]:
                    spf[x] = p
    return spf
`,

  "z": `
def z_function(s):
    z = [0] * len(s)
    l = r = 0
    for i in range(1, len(s)):
        if i < r:
            z[i] = min(r - i, z[i - l])
        while i + z[i] < len(s) and s[z[i]] == s[i + z[i]]:
            z[i] += 1
        if i + z[i] > r:
            l, r = i, i + z[i]
    return z
`,

  "lis": `
from bisect import bisect_left

def lis(a):
    tails = []
    for x in a:
        i = bisect_left(tails, x)
        if i == len(tails):
            tails.append(x)
        else:
            tails[i] = x
    return len(tails)
`,

  "knapsack": `
def knapsack(capacity, items):
    dp = [0] * (capacity + 1)
    for weight, value in items:
        for c in range(capacity, weight - 1, -1):
            dp[c] = max(dp[c], dp[c - weight] + value)
    return dp[capacity]
`,

  "prefix": `
class Prefix2D:
    def __init__(self, a):
        n, m = len(a), len(a[0]) if a else 0
        self.s = [[0] * (m + 1) for _ in range(n + 1)]
        for i, row in enumerate(a, 1):
            for j, value in enumerate(row, 1):
                self.s[i][j] = (value + self.s[i-1][j]
                                + self.s[i][j-1] - self.s[i-1][j-1])

    def query(self, r1, c1, r2, c2):
        s = self.s
        return s[r2][c2] - s[r1][c2] - s[r2][c1] + s[r1][c1]
`,

  "compress": `
def compress(a):
    ranks = {v: i for i, v in enumerate(sorted(set(a)))}
    return [ranks[v] for v in a]
`,

  "hull": `
def hull(points):
    def half(seq):
        stack = []
        for x, y in seq:
            while len(stack) >= 2:
                a, b = stack[-2]
                c, d = stack[-1]
                if (c-a)*(y-b) > (d-b)*(x-a):
                    break
                stack.pop()
            stack.append((x, y))
        return stack

    points = sorted(set(map(tuple, points)))
    if len(points) <= 1:
        return points
    return half(points)[:-1] + half(reversed(points))[:-1]
`,

  "submask": `
def submasks(mask):
    if mask < 0:
        raise ValueError("nonnegative masks only")
    sub = mask
    while True:
        yield sub
        if sub == 0:
            break
        sub = (sub - 1) & mask
`,

  "rollback": `
class RollbackDSU:
    def __init__(self, n):
        self.parent = list(range(n))
        self.size = [1] * n
        self.history = []

    def find(self, x):
        while self.parent[x] != x:
            x = self.parent[x]
        return x

    def snapshot(self):
        return len(self.history)

    def unite(self, a, b):
        a, b = self.find(a), self.find(b)
        if a == b:
            return
        if self.size[a] < self.size[b]:
            a, b = b, a
        self.history.append((a, b, self.size[a]))
        self.parent[b] = a
        self.size[a] += self.size[b]

    def rollback(self, snap):
        while len(self.history) > snap:
            a, b, old = self.history.pop()
            self.parent[b] = b
            self.size[a] = old
`,

  "sparse": `
class SparseMin:
    def __init__(self, a):
        self.table = [list(a)]
        width = 2
        while width <= len(a):
            prev = self.table[-1]
            self.table.append([min(prev[i], prev[i + width//2])
                               for i in range(len(a) - width + 1)])
            width *= 2

    def query(self, l, r):
        k = (r - l).bit_length() - 1
        return min(self.table[k][l], self.table[k][r - (1 << k)])
`,

  "manacher": `
def odd_palindromes(s):
    radius = [0] * len(s)
    l, r = 0, -1
    for i in range(len(s)):
        k = 1 if i > r else min(radius[l + r - i], r - i + 1)
        while i >= k and i + k < len(s) and s[i - k] == s[i + k]:
            k += 1
        radius[i] = k
        if i + k - 1 > r:
            l, r = i - k + 1, i + k - 1
    return radius
`,

  "kruskal": `
def kruskal(n, edges):
    parent = list(range(n))
    size = [1] * n
    def find(x):
        while x != parent[x]:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    cost, components = 0, n
    for w, u, v in sorted(edges):
        a, b = find(u), find(v)
        if a == b:
            continue
        if size[a] < size[b]:
            a, b = b, a
        parent[b] = a
        size[a] += size[b]
        cost += w
        components -= 1
    return cost, components
`,

  "inverse": `
def inverse(a, mod):
    if mod <= 1:
        return None
    a, b = a % mod, mod
    x, y = 1, 0
    while b:
        q, r = divmod(a, b)
        a, b = b, r
        x, y = y, x - q * y
    return x % mod if a == 1 else None
`,

  "monotonic": `
def next_greater(a):
    stack = []
    answer = [-1] * len(a)
    for i, x in enumerate(a):
        while stack and a[stack[-1]] < x:
            answer[stack.pop()] = i
        stack.append(i)
    return answer
`,

  "pbds-ordered-set": `
from bisect import bisect_left

# 內建串列：排名 O(log n)，取第 k 小 O(1)，插入和刪除 O(n)。
class OrderedSet:
    def __init__(self):
        self.values = []

    def insert(self, x):
        i = self.order_of_key(x)
        if i == len(self.values) or self.values[i] != x:
            self.values.insert(i, x)

    def erase(self, x):
        i = self.order_of_key(x)
        if i == len(self.values) or self.values[i] != x:
            return False
        self.values.pop(i)
        return True

    def order_of_key(self, x):
        return bisect_left(self.values, x)

    def find_by_order(self, k):
        return self.values[k] if 0 <= k < len(self.values) else None
`,

  "pbds-ordered-multiset": `
from bisect import bisect_left, bisect_right, insort

# 允許重複值。排名 O(log n)，插入和刪除 O(n)。
class OrderedMultiset:
    def __init__(self):
        self.values = []

    def insert(self, x):
        insort(self.values, x)

    def erase_one(self, x):
        i = self.count_less(x)
        if i == len(self.values) or self.values[i] != x:
            return False
        self.values.pop(i)
        return True

    def count_less(self, x):
        return bisect_left(self.values, x)

    def count_equal(self, x):
        return bisect_right(self.values, x) - self.count_less(x)

    def find_by_order(self, k):
        return self.values[k] if 0 <= k < len(self.values) else None
`,

  "pbds-hash": `
def frequency_example():
    freq = {}
    for x in (3, 4, 3):
        freq[x] = freq.get(x, 0) + 1
    return freq.get(3, 0)
`,

  "merge-sort": `
def merge_sort(a):
    buf = [0] * len(a)

    def sort(l, r):
        if r - l < 2:
            return 0
        m = (l + r) // 2
        count = sort(l, m) + sort(m, r)
        i, j = l, m
        for k in range(l, r):
            if j == r or (i < m and a[i] <= a[j]):
                buf[k] = a[i]
                i += 1
            else:
                buf[k] = a[j]
                j += 1
                count += m - i
        a[l:r] = buf[l:r]
        return count

    return sort(0, len(a))
`,

  "heap-comparator": `
from heapq import heappop, heappush

# 優先級由大到小，同級依抵達時間由早到晚。
jobs = []
for priority, arrival in [(3, 5), (5, 8), (5, 2)]:
    heappush(jobs, (-priority, arrival))

while jobs:
    negative_priority, arrival = heappop(jobs)
    print(-negative_priority, arrival)
`,

  "flat-edges": `
class FlatGraph:
    def __init__(self, n):
        self.head = [-1] * n
        self.to, self.weight, self.next = [], [], []

    def add(self, u, v, weight=1):
        self.next.append(self.head[u])
        self.head[u] = len(self.to)
        self.to.append(v)
        self.weight.append(weight)

    def neighbors(self, u):
        i = self.head[u]
        while i != -1:
            yield self.to[i], self.weight[i]
            i = self.next[i]
`,

  "kosaraju": `
def kosaraju(g):
    n = len(g)
    rev = [[] for _ in g]
    for u, neighbors in enumerate(g):
        for v in neighbors:
            rev[v].append(u)

    seen = [False] * n
    order = []
    for start in range(n):
        if seen[start]:
            continue
        seen[start] = True
        stack = [(start, iter(g[start]))]
        while stack:
            u, edges = stack[-1]
            v = next(edges, None)
            if v is None:
                order.append(u)
                stack.pop()
            elif not seen[v]:
                seen[v] = True
                stack.append((v, iter(g[v])))

    comp = [-1] * n
    count = 0
    for root in reversed(order):
        if comp[root] != -1:
            continue
        comp[root] = count
        stack = [root]
        while stack:
            for v in rev[stack.pop()]:
                if comp[v] == -1:
                    comp[v] = count
                    stack.append(v)
        count += 1
    return comp
`,

  "tarjan-2sat": `
def tarjan(g):
    n = len(g)
    enter, low, comp = [-1] * n, [0] * n, [-1] * n
    stack = []
    clock = count = 0

    def dfs(u):
        nonlocal clock, count
        enter[u] = low[u] = clock
        clock += 1
        stack.append(u)
        for v in g[u]:
            if enter[v] < 0:
                dfs(v)
                low[u] = min(low[u], low[v])
            elif comp[v] < 0:
                low[u] = min(low[u], enter[v])
        if low[u] == enter[u]:
            while True:
                v = stack.pop()
                comp[v] = count
                if v == u:
                    break
            count += 1

    for u in range(n):
        if enter[u] < 0:
            dfs(u)
    return comp

class TwoSat:
    def __init__(self, n):
        self.g = [[] for _ in range(2 * n)]

    def clause(self, a, b):  # 2*i 代表 x_i，2*i+1 代表其否定
        self.g[a ^ 1].append(b)
        self.g[b ^ 1].append(a)

    def solve(self):
        c = tarjan(self.g)
        if any(c[i] == c[i+1] for i in range(0, len(c), 2)):
            return None
        return [c[i] < c[i+1] for i in range(0, len(c), 2)]
`,

  "spfa": `
from collections import deque
from math import inf

# g[u] 存 (終點, 邊權)。可達負環時回傳 None。
def spfa(g, source):
    n = len(g)
    dist, length = [inf] * n, [0] * n
    queued = [False] * n
    dist[source] = 0
    q = deque([source])
    queued[source] = True
    while q:
        u = q.popleft()
        queued[u] = False
        for v, w in g[u]:
            if dist[u] + w >= dist[v]:
                continue
            dist[v] = dist[u] + w
            length[v] = length[u] + 1
            if length[v] >= n:
                return None
            if not queued[v]:
                q.append(v)
                queued[v] = True
    return dist
`,

  "dfs-relax": `
def has_negative_cycle_dfs(g):
    dist = [0] * len(g)
    active = [False] * len(g)

    def relax(u):
        active[u] = True
        for v, w in g[u]:
            if dist[u] + w < dist[v]:
                if active[v]:
                    return True
                dist[v] = dist[u] + w
                if relax(v):
                    return True
        active[u] = False
        return False

    return any(relax(u) for u in range(len(g)))
`,

  "rolling-hash": `
class RollingHash:
    mods = (1_000_000_007, 1_000_000_009)
    base = 911382323

    def __init__(self, s):
        self.rows = []
        for mod in self.mods:
            h, p = [0], [1]
            for ch in s:
                h.append((h[-1] * self.base + ord(ch) + 1) % mod)
                p.append(p[-1] * self.base % mod)
            self.rows.append((h, p, mod))

    def range(self, l, r):
        return tuple((h[r] - h[l] * p[r-l]) % mod
                     for h, p, mod in self.rows)
`,

  "integer-digits": `
def binary_digits(value):
    return max(1, abs(value).bit_length())

def decimal_digits(value):
    value = abs(value)
    digits = 1
    while value >= 10:
        digits += 1
        value //= 10
    return digits
`,

  "ext-gcd": `
def bezout(a, b):
    if b == 0:
        return abs(a), (1 if a >= 0 else -1), 0
    g, x, y = bezout(b, a % b)
    return g, y, x - (a // b) * y

def solve_ax_by(a, b, c):
    g, x, y = bezout(a, b)
    if not g:
        return (0, 0) if not c else None
    if c % g:
        return None
    return x * (c // g), y * (c // g)
`,

  "matrix-power": `
def multiply(a, b, mod):
    columns = list(zip(*b))
    return [[sum(x * y for x, y in zip(row, col)) % mod
             for col in columns] for row in a]

def matrix_pow(a, exponent, mod):
    if exponent < 0 or mod <= 0:
        raise ValueError("require exponent >= 0 and mod > 0")
    n = len(a)
    ans = [[int(i == j) % mod for j in range(n)] for i in range(n)]
    while exponent:
        if exponent & 1:
            ans = multiply(ans, a, mod)
        a = multiply(a, a, mod)
        exponent >>= 1
    return ans
`,

  "lucas": `
class Lucas:
    def __init__(self, prime):
        self.p = p = prime  # p 為質數
        self.fact = f = [1] * p
        self.inv = inv = [1] * p
        for i in range(1, p):
            f[i] = f[i-1] * i % p
        inv[-1] = pow(f[-1], p - 2, p)
        for i in range(p - 1, 0, -1):
            inv[i-1] = inv[i] * i % p

    def choose(self, n, k):
        p, f, inv = self.p, self.fact, self.inv
        result = 1
        while k:
            i, j = n % p, k % p
            if i < j:
                return 0
            result = result * f[i] * inv[j] * inv[i-j] % p
            n, k = n // p, k // p
        return result
`,

  "factorization": `
def factorize(n):
    if n < 1:
        raise ValueError("positive integers only")
    factors = []
    p = 2
    while p * p <= n:
        count = 0
        while n % p == 0:
            n //= p
            count += 1
        if count:
            factors.append((p, count))
        p += 1
    if n > 1:
        factors.append((n, 1))
    return factors
`,

  "lazy-segment": `
class LazySum:
    def __init__(self, n):
        self.n = n
        self.total = [0] * (4*n)
        self.lazy = [0] * (4*n)

    def _walk(self, p, l, r, a, b, delta):
        if b <= l or r <= a:
            return 0
        if a <= l and r <= b:
            self.total[p] += (r-l) * delta
            self.lazy[p] += delta
            return self.total[p]
        m = (l + r) // 2
        for child, width in ((2*p, m-l), (2*p+1, r-m)):
            self.total[child] += width * self.lazy[p]
            self.lazy[child] += self.lazy[p]
        self.lazy[p] = 0
        value = (self._walk(2*p, l, m, a, b, delta)
                 + self._walk(2*p+1, m, r, a, b, delta))
        self.total[p] = self.total[2*p] + self.total[2*p+1]
        return value

    def add(self, l, r, delta):
        if l < r:
            self._walk(1, 0, self.n, l, r, delta)

    def query(self, l, r):
        return self._walk(1, 0, self.n, l, r, 0) if l < r else 0
`,

  "dynamic-segment": `
class DynamicSum:
    def __init__(self, lo, hi):
        self.lo, self.hi = lo, hi
        self.tree = {}

    def add(self, at, delta):
        l, r, p = self.lo, self.hi, 1
        if not l <= at < r:
            raise IndexError(at)
        while True:
            self.tree[p] = self.tree.get(p, 0) + delta
            if l + 1 == r:
                return
            m = (l + r) // 2
            if at < m:
                r, p = m, 2*p
            else:
                l, p = m, 2*p+1

    def query(self, a, b):
        def visit(p, l, r):
            if p not in self.tree or b <= l or r <= a:
                return 0
            if a <= l and r <= b:
                return self.tree[p]
            m = (l + r) // 2
            return visit(2*p, l, m) + visit(2*p+1, m, r)
        return visit(1, self.lo, self.hi)
`,

  "bipartite-matching": `
def match_right(adj, rights):
    owner = [-1] * rights
    seen = [-1] * rights

    def augment(u, stamp):
        for v in adj[u]:
            if seen[v] == stamp:
                continue
            seen[v] = stamp
            if owner[v] < 0 or augment(owner[v], stamp):
                owner[v] = u
                return True
        return False

    for u in range(len(adj)):
        augment(u, u)
    return owner
`,

  "hungarian-cost": `
def assign_min(cost):
    n, m = len(cost), len(cost[0]) if cost else 0
    if n > m:
        raise ValueError("need at least as many columns as rows")
    u, v = [0] * (n+1), [0] * (m+1)
    owner, prev = [0] * (m+1), [0] * (m+1)
    for i in range(1, n+1):
        owner[0] = i
        j = 0
        dist = [float("inf")] * (m+1)
        used = [False] * (m+1)
        while owner[j]:
            used[j] = True
            a = owner[j]
            step, k = float("inf"), 0
            for b in range(1, m+1):
                if used[b]:
                    continue
                reduced = cost[a-1][b-1] - u[a] - v[b]
                if reduced < dist[b]:
                    dist[b], prev[b] = reduced, j
                if dist[b] < step:
                    step, k = dist[b], b
            for b in range(m+1):
                if used[b]:
                    u[owner[b]] += step
                    v[b] -= step
                else:
                    dist[b] -= step
            j = k
        while j:
            owner[j] = owner[prev[j]]
            j = prev[j]
    chosen = [-1] * n
    for j in range(1, m+1):
        if owner[j]:
            chosen[owner[j]-1] = j-1
    return -v[0], chosen
`,

  "lca": `
from collections import deque

class LCA:
    def __init__(self, g, root=0):
        n = len(g)
        self.depth = [-1] * n
        self.up = [[root] * n for _ in range(n.bit_length())]
        self.depth[root] = 0
        q = deque([root])
        while q:
            u = q.popleft()
            for v in g[u]:
                if self.depth[v] == -1:
                    self.depth[v] = self.depth[u] + 1
                    self.up[0][v] = u
                    q.append(v)
        for k in range(1, len(self.up)):
            prev = self.up[k-1]
            self.up[k] = [prev[prev[v]] for v in range(n)]

    def query(self, a, b):
        if self.depth[a] < self.depth[b]:
            a, b = b, a
        diff = self.depth[a] - self.depth[b]
        for k in range(len(self.up)):
            if (diff >> k) & 1:
                a = self.up[k][a]
        if a == b:
            return a
        for row in reversed(self.up):
            if row[a] != row[b]:
                a, b = row[a], row[b]
        return self.up[0][a]
`,

  "centroid": `
class CentroidTree:
    def __init__(self, g):
        self.parent = [-1] * len(g)
        removed = set()
        def build(start, parent):
            prev, size = {start: -1}, {}
            order = [start]
            for u in order:
                for v in g[u]:
                    if v not in removed and v != prev[u]:
                        prev[v] = u
                        order.append(v)
            for u in reversed(order):
                size[u] = 1 + sum(size[v] for v in g[u] if prev.get(v) == u)
            c = start
            while True:
                heavy = next((v for v in g[c] if prev.get(v) == c
                              and 2*size[v] > len(order)), None)
                if heavy is None:
                    break
                c = heavy
            removed.add(c)
            self.parent[c] = parent
            for v in g[c]:
                if v not in removed:
                    build(v, c)

        if g:
            build(0, -1)
`,

  "geometry-basic": `
def cross(a, b, c):
    return ((b[0] - a[0]) * (c[1] - a[1])
            - (b[1] - a[1]) * (c[0] - a[0]))

def on_segment(a, b, p):
    return cross(a, b, p) == 0 and all(
        min(x, y) <= z <= max(x, y) for x, y, z in zip(a, b, p)
    )

def intersects(a, b, c, d):
    if cross(a, b, c)*cross(a, b, d) < 0 and cross(c, d, a)*cross(c, d, b) < 0:
        return True
    return (on_segment(a, b, c) or on_segment(a, b, d)
            or on_segment(c, d, a) or on_segment(c, d, b))
`,

  "circle-intersection": `
from math import hypot, sqrt

# 圓以 (x, y, 半徑) 表示。只回傳有限個交點。
def circle_intersections(a, b, eps=1e-10):
    x, y, r = a
    u, v, s = b
    dx, dy = u-x, v-y
    d = hypot(dx, dy)
    if d < eps or d > r+s+eps or d < abs(r-s)-eps:
        return []
    along = (r*r - s*s + d*d) / (2*d)
    h = sqrt(max(0, r*r - along*along))
    px, py = x + along*dx/d, y + along*dy/d
    if h < eps:
        return [(px, py)]
    return [(px - h*dy/d, py + h*dx/d),
            (px + h*dy/d, py - h*dx/d)]
`,

  "circumcenter": `
def circumcenter(a, b, c):
    x, y = a
    bx, by = b[0]-x, b[1]-y
    cx, cy = c[0]-x, c[1]-y
    det = 2 * (bx*cy - by*cx)
    if abs(det) < 1e-12:
        return None
    b2, c2 = bx*bx + by*by, cx*cx + cy*cy
    return x + (cy*b2-by*c2)/det, y + (bx*c2-cx*b2)/det
`,

  "circle-union": `
from math import acos, atan2, cos, hypot, sin, tau

# disks = [(x, y, 半徑), ...]
def disk_union(disks):
    twice, eps = 0.0, 1e-10
    for i, (x, y, r) in enumerate(disks):
        if r <= 0:
            continue
        spans = []
        for j, (u, v, s) in enumerate(disks):
            if i == j or s <= 0:
                continue
            d = hypot(u-x, v-y)
            if d + r <= s + eps and (d > eps or s > r + eps or j < i):
                break  # 被包住或和較早的圓重合
            if d <= eps or d >= r+s or d+s <= r:
                continue
            mid = atan2(v-y, u-x)
            width = acos(max(-1, min(1, (r*r+d*d-s*s)/(2*r*d))))
            lo = (mid - width) % tau
            hi = lo + 2 * width
            spans.append((lo, min(tau, hi)))
            if hi > tau:
                spans.append((0, hi - tau))
        else:
            last = 0
            for a, b in sorted(spans) + [(tau, tau)]:
                if last < a:
                    twice += (r*r*(a-last) + r*x*(sin(a)-sin(last))
                              + r*y*(cos(last)-cos(a)))
                last = max(last, b)
    return twice / 2
`,

  "pair-hash": `
from collections import Counter

cells = Counter()
cells[2, 3] += 1
cells[2, 3] += 1
cells[3, 2] += 1
print(cells[2, 3], cells[3, 2])  # 2 1
`,

  "salted-hash": `
from secrets import randbits

# 競賽計數用途：將鍵轉成帶隨機鹽的 64 位整數。
MASK = (1 << 64) - 1
SALT = randbits(64)

def mix(x):
    x = (x + SALT + 0x9e3779b97f4a7c15) & MASK
    x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9 & MASK
    x = (x ^ (x >> 27)) * 0x94d049bb133111eb & MASK
    return x ^ (x >> 31)

counts = {}
for value in (3, 4, 3):
    key = mix(value)
    counts[key] = counts.get(key, 0) + 1
print(counts[mix(3)])  # 2
`,

  "fast-io": `
import sys

def main():
    tokens = sys.stdin.buffer.read().split()
    if not tokens:
        return
    n = int(tokens[0])
    sys.stdout.write(str(n) + "\\n")

if __name__ == "__main__":
    main()
`,

  "circle-overlap": `
from math import acos, hypot, pi, sqrt

def overlap(r, s, d):
    if d >= r + s:
        return 0.0
    if d <= abs(r - s):
        return pi * min(r, s)**2
    def segment(radius, x):
        angle = acos(max(-1, min(1, x / radius)))
        return radius**2 * angle - x * sqrt(max(0, radius**2 - x*x))
    x = (r*r - s*s + d*d) / (2*d)
    return segment(r, x) + segment(s, d-x)

def line_circle(a, b, center, radius, eps=1e-10):
    x, y = a
    dx, dy = b[0]-x, b[1]-y
    length = hypot(dx, dy)
    if not length:
        return []
    dx, dy = dx/length, dy/length
    t = (center[0]-x)*dx + (center[1]-y)*dy
    px, py = x + t*dx, y + t*dy
    d = hypot(px - center[0], py - center[1])
    if d > radius + eps:
        return []
    h = sqrt(max(0, radius*radius - d*d))
    if h < eps:
        return [(px, py)]
    return [(px-h*dx, py-h*dy), (px+h*dx, py+h*dy)]
`,

  "disk-polygon": `
from math import atan2, sqrt

def disk_polygon(polygon, center, radius):
    # 用複數的實部與虛部表示座標
    points = [complex(x-center[0], y-center[1]) for x, y in polygon]
    r2 = radius**2
    total = 0.0
    for a, b in zip(points, points[1:] + points[:1]):
        d = b - a
        if d == 0:
            continue
        A = abs(d)**2
        B = 2 * (a.conjugate()*d).real
        C = abs(a)**2 - r2
        disc = B*B - 4*A*C
        cuts = [0, 1]
        if disc >= 0:
            for sign in (-1, 1):
                t = (-B + sign * sqrt(disc)) / (2*A)
                if 0 < t < 1:
                    cuts.append(t)
        cuts.sort()
        for start, end in zip(cuts, cuts[1:]):
            u, v = a + d*start, a + d*end
            product = u.conjugate() * v
            if abs((u+v)/2) < radius:
                total += product.imag
            else:
                total += r2 * atan2(product.imag, product.real)
    return abs(total) / 2
`,

  "range-min-add": `
from math import inf

class RangeExtreme:
    def __init__(self, n):
        self.n = n
        self.lo, self.hi, self.lazy = [[0] * (4*n) for _ in range(3)]

    def _apply(self, p, d):
        self.lo[p] += d
        self.hi[p] += d
        self.lazy[p] += d

    def _walk(self, p, l, r, a, b, d):
        if b <= l or r <= a:
            return inf, -inf
        if a <= l and r <= b:
            self._apply(p, d)
            return self.lo[p], self.hi[p]
        m = (l + r) // 2
        self._apply(2*p, self.lazy[p])
        self._apply(2*p+1, self.lazy[p])
        self.lazy[p] = 0
        x, y = self._walk(2*p, l, m, a, b, d)
        u, v = self._walk(2*p+1, m, r, a, b, d)
        self.lo[p] = min(self.lo[2*p], self.lo[2*p+1])
        self.hi[p] = max(self.hi[2*p], self.hi[2*p+1])
        return min(x, u), max(y, v)

    def add(self, l, r, d):
        if l < r:
            self._walk(1, 0, self.n, l, r, d)

    def query(self, l, r):
        if not 0 <= l < r <= self.n:
            raise ValueError("require 0 <= l < r <= n")
        return self._walk(1, 0, self.n, l, r, 0)
`,
};

export type TemplateId = keyof typeof pythonTemplates;
