using System.Collections.Concurrent;

namespace SopraPm.Api.Data;

/// <summary>
/// Mengingat pengecekan skema yang sudah berhasil, supaya tidak ditanyakan ke
/// database di setiap permintaan. Hasil "belum ada" tidak diingat, jadi migrasi
/// yang dijalankan saat API menyala tetap terdeteksi.
/// </summary>
public static class SchemaCache
{
    private static readonly ConcurrentDictionary<string, bool> Ready = new();

    /// <summary><paramref name="sql"/> harus mengembalikan 1 jika skemanya sudah ada.</summary>
    public static async Task<bool> CheckAsync(Db db, string sql)
    {
        if (Ready.ContainsKey(sql)) return true;
        if (await db.FetchOneAsync<int>(sql) != 1) return false;
        Ready[sql] = true;
        return true;
    }
}
