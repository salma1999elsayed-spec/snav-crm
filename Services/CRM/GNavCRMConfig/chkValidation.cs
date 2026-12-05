namespace CRM.CRMConfig
{
    public static class chkValidation
    {
       public static bool IsObjectRepeated<T>(List<T> list)
        {
            HashSet<T> set = new HashSet<T>();

            foreach (T item in list)
            {
                if (set.Contains(item))
                {
                    return true; 
                }
                set.Add(item);
            }

            return false; // No repeated objects found
        }

     
    }
}
